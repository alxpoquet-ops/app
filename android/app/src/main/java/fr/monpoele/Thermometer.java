package fr.monpoele;

import org.json.JSONObject;

import java.nio.ByteBuffer;
import java.nio.ByteOrder;

/** Dernière mesure du thermomètre externe + décodeurs des annonces Bluetooth. */
final class Thermometer {
    static final double SHELLY_MAX_AGE = 60; // minutes : la passerelle n'envoie une mesure que lorsqu'elle change
    static final String ENCRYPTED_TEXT = "Ce thermomètre est protégé par un code (chiffré dans l'appli Shelly) : "
        + "réinitialisez-le, ou passez par la passerelle Shelly";
    Double temperature, humidity, battery;
    String source;
    long at;

    void update(double temp, Double hum, Double bat, String source) {
        update(temp, hum, bat, source, System.currentTimeMillis());
    }

    synchronized void update(double temp, Double hum, Double bat, String source, long at) {
        if (temp < -40 || temp > 80) throw new IllegalArgumentException("Température invraisemblable");
        if (at < this.at) return; // une autre source a déjà donné plus récent
        this.temperature = Math.round(temp * 100) / 100.0;
        this.humidity = hum == null ? null : Math.round(hum * 10) / 10.0;
        this.battery = bat == null ? null : (double) Math.round(bat);
        this.source = source;
        this.at = at;
    }

    synchronized Double ageMinutes() {
        return at == 0 ? null : (System.currentTimeMillis() - at) / 60000.0;
    }

    synchronized Double freshTemperature(double maxAgeMinutes) {
        Double age = ageMinutes();
        if ("shelly".equals(source)) maxAgeMinutes = Math.max(maxAgeMinutes, SHELLY_MAX_AGE);
        return age == null || age > maxAgeMinutes ? null : temperature;
    }

    synchronized JSONObject state() throws Exception {
        Double age = ageMinutes();
        return new JSONObject().put("temperature", Num.json(temperature)).put("humidity", Num.json(humidity))
            .put("battery", Num.json(battery)).put("source", source == null ? JSONObject.NULL : source)
            .put("age_minutes", age == null ? JSONObject.NULL : Math.round(age * 10) / 10.0);
    }

    // ------------------------------------------------------------ décodeurs
    /** Le capteur a été protégé par un code dans l'appli Shelly : seule sa passerelle sait le lire. */
    static boolean bthomeEncrypted(byte[] d) {
        return d != null && d.length > 0 && (d[0] & 1) != 0;
    }

    /** Résultat : {temperature, humidity, battery} ou null. */
    static double[] parseBthome(byte[] d) {
        if (d == null || d.length < 2 || (d[0] & 1) != 0) return null;
        Double t = null, h = null, b = null;
        int i = 1;
        while (i < d.length) {
            int obj = d[i] & 0xFF;
            int size = bthomeSize(obj);
            if (size <= 0 || i + 1 + size > d.length) break;
            ByteBuffer buf = ByteBuffer.wrap(d, i + 1, size).order(ByteOrder.LITTLE_ENDIAN);
            switch (obj) {
                case 0x01: b = (double) (d[i + 1] & 0xFF); break;
                case 0x02: t = buf.getShort() / 100.0; break;
                case 0x45: t = buf.getShort() / 10.0; break;
                case 0x03: h = (buf.getShort() & 0xFFFF) / 100.0; break;
                case 0x2E: h = (double) (d[i + 1] & 0xFF); break;
                default:
            }
            i += 1 + size;
        }
        return t == null ? null : new double[]{t, h == null ? Double.NaN : h, b == null ? Double.NaN : b};
    }

    private static int bthomeSize(int id) {
        if (id == 0x00 || id == 0x01 || id == 0x09 || id == 0x0F || id == 0x10 || id == 0x11 || id == 0x2E || id == 0x2F
            || (id >= 0x15 && id <= 0x2D) || id == 0x3A || id == 0x46 || (id >= 0x5A && id <= 0x5D) || id == 0x60 || id == 0x64) return 1;
        if (id == 0x02 || id == 0x03 || (id >= 0x06 && id <= 0x08) || (id >= 0x0C && id <= 0x0E) || (id >= 0x12 && id <= 0x14)
            || id == 0x3D || (id >= 0x3F && id <= 0x41) || (id >= 0x43 && id <= 0x45) || (id >= 0x47 && id <= 0x4A)
            || id == 0x51 || id == 0x52 || id == 0x5E || id == 0x5F || id == 0xF0) return 2;
        if (id == 0x04 || id == 0x05 || id == 0x0A || id == 0x0B || id == 0x42 || id == 0x4B || id == 0xF2) return 3;
        if ((id >= 0x4C && id <= 0x50) || id == 0xF1) return 4;
        return -1;
    }

    /** Formats ATC1441 (13 octets) et pvvx (15 octets). */
    static double[] parseEnv(byte[] d) {
        if (d == null) return null;
        if (d.length == 13) {
            ByteBuffer b = ByteBuffer.wrap(d).order(ByteOrder.BIG_ENDIAN);
            return new double[]{b.getShort(6) / 10.0, d[8] & 0xFF, d[9] & 0xFF};
        }
        if (d.length >= 15) {
            ByteBuffer b = ByteBuffer.wrap(d).order(ByteOrder.LITTLE_ENDIAN);
            return new double[]{b.getShort(6) / 100.0, (b.getShort(8) & 0xFFFF) / 100.0, d[12] & 0xFF};
        }
        return null;
    }

    static double[] parseGovee(byte[] d) {
        if (d == null || d.length < 5) return null;
        int raw = ((d[1] & 0xFF) << 16) | ((d[2] & 0xFF) << 8) | (d[3] & 0xFF);
        boolean negative = (raw & 0x800000) != 0;
        raw &= 0x7FFFFF;
        double t = (raw / 1000) / 10.0;
        return new double[]{negative ? -t : t, (raw % 1000) / 10.0, d[4] & 0x7F};
    }
}
