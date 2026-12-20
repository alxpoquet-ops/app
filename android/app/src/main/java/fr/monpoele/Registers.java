package fr.monpoele;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.Map;

/** Décodage / encodage des registres Micronova (voir poele/registers.py). */
final class Registers {
    static final int READING_ERROR_VALUE = 0x8000;
    static final int EEPROM_OFFSET_THRESHOLD = 32768;

    private Registers() {
    }

    static Double decode(JSONObject reg, Integer raw) {
        if (raw == null || raw == READING_ERROR_VALUE) return null;
        int masked = raw & reg.optInt("mask", 0xFFFF);
        try {
            return Expr.eval(formula(reg.optString("formula", "#"), masked));
        } catch (RuntimeException e) {
            return (double) masked;
        }
    }

    static int encode(JSONObject reg, double value) {
        int raw = (int) Expr.eval(formula(reg.optString("formula_inverse", "#"), value));
        if (reg.optBoolean("is_hex", false)) raw = Integer.parseInt(Integer.toString(raw), 16);
        return raw;
    }

    private static String formula(String f, double value) {
        if (f == null || f.isEmpty()) f = "#";
        return f.replace("#", "(" + Num.plain(value) + ")").replace("Mod", "%");
    }

    static Map<Double, String> options(JSONObject reg, String language) {
        Map<Double, String> out = new LinkedHashMap<>();
        if (reg == null) return out;
        JSONArray enc = reg.optJSONArray("enc_val");
        if (enc == null) return out;
        boolean has = false;
        for (int i = 0; i < enc.length(); i++) {
            JSONObject o = enc.optJSONObject(i);
            if (o != null && language.equals(o.optString("lang"))) has = true;
        }
        String lang = has ? language : "ENG";
        for (int i = 0; i < enc.length(); i++) {
            JSONObject o = enc.optJSONObject(i);
            if (o != null && lang.equals(o.optString("lang"))) {
                out.put(o.optDouble("value"), o.optString("description"));
            }
        }
        return out;
    }

    /** Libellé de la valeur si le registre en décrit un, sinon la valeur. */
    static Object describe(JSONObject reg, Double value, String language) {
        if (value == null) return null;
        String label = options(reg, language).get(value);
        return label != null ? label : value;
    }

    /** Registre ENABLE : la commande associée est-elle autorisée pour cette valeur ? null si inconnu. */
    static Boolean enableOk(JSONObject reg, Double value) {
        if (value == null) return null;
        org.json.JSONArray allowed = reg.optJSONArray("enable_val");
        if (allowed == null || allowed.length() == 0) return value == 1;
        for (int i = 0; i < allowed.length(); i++) {
            JSONObject o = allowed.optJSONObject(i);
            if (o != null && o.has("value") && o.optDouble("value") == value) return true;
        }
        return false;
    }

    static boolean isEeprom(JSONObject reg) {
        return reg.optBoolean("eeprom", false) || reg.optInt("offset", 0) >= EEPROM_OFFSET_THRESHOLD;
    }

    static double step(JSONObject reg) {
        if (reg.optString("formula", "").contains("/2")) return 0.5;
        double s = reg.optDouble("step", 1);
        return Double.isNaN(s) || s <= 0 ? 1 : s;
    }

    /** Petit évaluateur d'expressions : + - * / %, comparaisons, IF(a,b,c), int(x). */
    static final class Expr {
        private final String s;
        private int i;

        private Expr(String s) {
            this.s = s;
        }

        static double eval(String src) {
            Expr e = new Expr(src.replace(" ", ""));
            double v = e.comparison();
            if (e.i != e.s.length()) throw new IllegalArgumentException("Formule invalide : " + src);
            return v;
        }

        private boolean eat(String tok) {
            if (s.startsWith(tok, i)) {
                i += tok.length();
                return true;
            }
            return false;
        }

        private double comparison() {
            double a = additive();
            while (true) {
                if (eat(">=")) a = a >= additive() ? 1 : 0;
                else if (eat("<=")) a = a <= additive() ? 1 : 0;
                else if (eat("==")) a = a == additive() ? 1 : 0;
                else if (eat("!=") || eat("<>")) a = a != additive() ? 1 : 0;
                else if (eat(">")) a = a > additive() ? 1 : 0;
                else if (eat("<")) a = a < additive() ? 1 : 0;
                else if (eat("=")) a = a == additive() ? 1 : 0;
                else return a;
            }
        }

        private double additive() {
            double a = multiplicative();
            while (true) {
                if (eat("+")) a += multiplicative();
                else if (eat("-")) a -= multiplicative();
                else return a;
            }
        }

        private double multiplicative() {
            double a = unary();
            while (true) {
                if (eat("*")) a *= unary();
                else if (eat("/")) a /= unary();
                else if (eat("%")) {
                    double b = unary();
                    a = a - b * Math.floor(a / b);
                } else return a;
            }
        }

        private double unary() {
            if (eat("-")) return -unary();
            if (eat("+")) return unary();
            return primary();
        }

        private double primary() {
            if (eat("(")) {
                double v = comparison();
                if (!eat(")")) throw new IllegalArgumentException("Parenthèse manquante");
                return v;
            }
            int start = i;
            while (i < s.length() && (Character.isDigit(s.charAt(i)) || s.charAt(i) == '.')) i++;
            if (i > start) return Double.parseDouble(s.substring(start, i));
            while (i < s.length() && Character.isLetter(s.charAt(i))) i++;
            String name = s.substring(start, i);
            if (name.isEmpty() || !eat("(")) throw new IllegalArgumentException("Formule invalide");
            if (name.equalsIgnoreCase("IF")) {
                double cond = comparison();
                eat(",");
                double a = comparison();
                eat(",");
                double b = comparison();
                eat(")");
                return cond != 0 ? a : b;
            }
            if (name.equals("int")) {
                double v = comparison();
                eat(")");
                return v < 0 ? Math.ceil(v) : Math.floor(v);
            }
            throw new IllegalArgumentException("Fonction inconnue : " + name);
        }
    }
}
