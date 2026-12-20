package fr.monpoele;

import org.json.JSONObject;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Accès au poêle : cloud Micronova ou poêle simulé. */
interface Backend {
    List<Device> devices() throws Exception;

    /** Valeurs brutes {offset: valeur}. */
    Map<Integer, Integer> read(Device device) throws Exception;

    /** Écrit des valeurs brutes {clé_registre: valeur}. */
    void write(Device device, LinkedHashMap<String, Integer> raw) throws Exception;

    /** État de connexion de chaque poêle vu par le cloud {id_device: en ligne} (requête légère). */
    Map<String, Boolean> onlineStatus() throws Exception;

    final class Device {
        String idDevice, idProduct, name, serial, product, mapId, mac;
        boolean online;
        Map<String, JSONObject> registers = new LinkedHashMap<>();
    }

    class StoveException extends Exception {
        StoveException(String message) {
            super(message);
        }
    }

    final class AuthException extends StoveException {
        AuthException(String message) {
            super(message);
        }
    }
}
