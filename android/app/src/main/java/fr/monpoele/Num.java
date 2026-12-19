package fr.monpoele;

import org.json.JSONObject;

import java.util.Locale;

/** Outils sur les nombres. */
final class Num {
    private Num() {
    }

    /** Nombre pour JSON : entier si possible, sinon décimal ; JSONObject.NULL si null. */
    static Object json(Double v) {
        if (v == null || v.isNaN()) return JSONObject.NULL;
        if (v == Math.rint(v) && Math.abs(v) < 1e15) return v.longValue();
        return Math.round(v * 100) / 100.0;
    }

    static Object json(Object o) {
        if (o == null) return JSONObject.NULL;
        if (o instanceof Double) return json((Double) o);
        return o;
    }

    static String plain(double v) {
        if (v == Math.rint(v)) return Long.toString((long) v);
        return Double.toString(v);
    }

    /** Affichage français : 21 ou 21,5. */
    static String fr(Double v) {
        if (v == null) return "--";
        if (v == Math.rint(v)) return Long.toString(v.longValue());
        return String.format(Locale.FRANCE, "%.1f", v);
    }

    static Double opt(JSONObject o, String key) {
        if (o == null || o.isNull(key) || !o.has(key)) return null;
        double d = o.optDouble(key, Double.NaN);
        return Double.isNaN(d) ? null : d;
    }
}
