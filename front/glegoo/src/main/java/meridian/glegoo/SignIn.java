package meridian.glegoo;

import java.net.URLDecoder;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Set;

import meridian.kernel.json.Json;

/**
 * Signing in to Google in the owner's own browser (OAuth 2.0 with PKCE, S256), without Google Play services and without a
 * password ever passing through Meridian. Plain Java: the JVM tests run it.
 *   https://developers.google.com/identity/protocols/oauth2/native-app
 * The owner's own project at Google is used: its "Desktop app" client, as the file Google lets him download. The browser comes
 * back to http://127.0.0.1:port on this phone with a code that only the one who knows the verifier can use.
 */
public final class SignIn {
    private SignIn() { }
    public static final String AUTH = "https://accounts.google.com/o/oauth2/v2/auth", TOKEN = "https://oauth2.googleapis.com/token", REVOKE = "https://oauth2.googleapis.com/revoke";
    static final String G = "https://www.googleapis.com/auth/";

    /** the least each service needs for what GleGoo offers; writing is asked for only when the owner first wants it */
    public static String scopes(String service, boolean write) {
        switch (service == null ? "" : service) {
            case "colab": return G + "colaboratory";
            case "drive": return write ? G + "drive.readonly " + G + "drive.file" : G + "drive.readonly";
            case "gmail": return write ? G + "gmail.readonly " + G + "gmail.compose " + G + "gmail.modify" : G + "gmail.readonly";
            case "calendar": return G + "calendar.calendarlist.readonly " + G + "calendar.events.freebusy " + (write ? G + "calendar.events" : G + "calendar.events.readonly");
            case "docs": return G + "drive.readonly " + (write ? G + "documents" : G + "documents.readonly");
            case "sheets": return G + "drive.readonly " + (write ? G + "spreadsheets" : G + "spreadsheets.readonly");
            case "slides": return G + "drive.readonly " + (write ? G + "presentations" : G + "presentations.readonly");
            case "tasks": return write ? G + "tasks" : G + "tasks.readonly";
            case "people": return G + "contacts.readonly " + G + "userinfo.profile";
            case "chat": return G + "chat.spaces.readonly " + G + "chat.messages.readonly" + (write ? " " + G + "chat.messages.create" : "");
            default:
                for (String[] s : MORE) if (s[0].equals(service)) return full(s[write ? 2 : 1]);
                return PLAIN.contains(" " + service + " ") ? G + "cloud-platform" : "";
        }
    }
    private static String full(String names) { StringBuilder b = new StringBuilder(); for (String n : names.split(" ")) b.append(b.length() == 0 ? "" : " ").append(G).append(n); return b.toString(); }
    /** what each of Google's other doors says itself that it needs (its /.well-known/oauth-protected-resource, read on 2 January 2027): id, to read, to write */
    private static final String[][] MORE = {
        { "workspace", "drive.readonly gmail.readonly calendar.readonly chat.messages.readonly", "drive.readonly gmail.readonly calendar.readonly chat.messages.readonly" },
        { "maps", "maps-platform.mapstools", "maps-platform.mapstools" },
        { "home", "home.platform.v2", "home.platform.v2" },
        { "paydev", "paydeveloper.merchant paydeveloper.issuer.readonly", "paydeveloper.merchant paydeveloper.issuer.readonly" },
        { "androidmgmt", "androidmanagement", "androidmanagement" },
        { "agentregistry", "agentregistry.read-write", "agentregistry.read-write" },
        { "aiplatformgenerate", "aiplatform", "aiplatform" },
        { "aiplatformmodels", "aiplatform", "aiplatform" },
        { "alloydb", "alloydb", "alloydb" },
        { "apikeys", "apikeys", "apikeys" },
        { "apihub", "apihub.readwrite", "apihub.readwrite" },
        { "appoptimize", "appoptimize", "appoptimize" },
        { "apptopology", "apptopology.read-write", "apptopology.read-write" },
        { "auditmanager", "cloud-auditmanager", "cloud-auditmanager" },
        { "backupdr", "cloud-backupdr", "cloud-backupdr" },
        { "bigquery", "bigquery", "bigquery" },
        { "bigquerydatatransfer", "bigquery", "bigquery" },
        { "bigquerymigration", "bigquerymigration devstorage.read_only", "bigquerymigration devstorage.read_only" },
        { "bigtableadmin", "bigtable.admin", "bigtable.admin" },
        { "capacityplanner", "capacityplanner", "capacityplanner" },
        { "clouderrorreporting", "stackdriver-integration", "stackdriver-integration" },
        { "cloudquotas", "cloudquotas", "cloudquotas" },
        { "cloudsupport", "cloudsupport", "cloudsupport" },
        { "cloudtrace", "trace.readonly", "trace.readonly" },
        { "compute", "compute", "compute" },
        { "container", "container", "container" },
        { "dataform", "bigquery cloud-platform", "bigquery cloud-platform" },
        { "datamigration", "cloud-datamigration", "cloud-datamigration" },
        { "dataplex", "dataplex.read-write", "dataplex.read-write" },
        { "dataproc", "dataproc", "dataproc" },
        { "datastream", "cloud-datastream", "cloud-datastream" },
        { "developerconnect", "developerconnect.read-write", "developerconnect.read-write" },
        { "discoveryengine", "discoveryengine.readwrite", "discoveryengine.readwrite" },
        { "file", "cloud-filer", "cloud-filer" },
        { "iam", "iam", "iam" },
        { "logging", "logging.admin", "logging.admin" },
        { "maintenance", "maintenance.read-write", "maintenance.read-write" },
        { "managedkafka", "managedkafka", "managedkafka" },
        { "memorystore", "memorystore.read-write", "memorystore.read-write" },
        { "monitoring", "monitoring", "monitoring" },
        { "netapp", "cloud-netapp", "cloud-netapp" },
        { "oracledatabase", "oracle-database", "oracle-database" },
        { "orgpolicy", "organizationpolicy", "organizationpolicy" },
        { "policyassist", "policyassist", "policyassist" },
        { "policytroubleshooter", "cloud-policytroubleshooter.readonly", "cloud-policytroubleshooter.readonly" },
        { "pubsub", "pubsub", "pubsub" },
        { "recommender", "cloud-recommender.readonly", "cloud-recommender.readonly" },
        { "redis", "redis.read-write", "redis.read-write" },
        { "run", "run", "run" },
        { "saasservicemgmt", "saasservicemgmt.readonly", "saasservicemgmt.read-write" },
        { "securitycenter", "securitycenter", "securitycenter" },
        { "servicehealth", "servicehealth", "servicehealth" },
        { "spanner", "spanner.admin spanner.data", "spanner.admin spanner.data" },
        { "sqladmin", "cloudsql", "cloudsql" }
    };
    /** those that name only the wide one, or none */
    private static final String PLAIN = " stitch cloudasset cloudbilling cloudcli cloudlocationfinder cloudmeta cloudproductregistry cloudresourcemanager databasecenter databaseinsights datalineage firebasedataconnect firestore geminicloudassist networkmanagement securitycentermanagement storage vectorsearch ";
    /** true when everything in need was given (the wider form of a scope counts for its readonly one) */
    public static boolean covers(String given, String need) {
        Set<String> g = new LinkedHashSet<>(java.util.Arrays.asList((given == null ? "" : given).trim().split("\\s+")));
        for (String n : (need == null ? "" : need).trim().split("\\s+")) if (!n.isEmpty() && !g.contains(n) && !(n.endsWith(".readonly") && g.contains(n.substring(0, n.length() - 9)))) return false;
        return !(need == null || need.trim().isEmpty());
    }

    /** the file Google gives for a Desktop client: {id, secret, project}; {why} when it is another file */
    public static Map<String, String> client(String file) {
        Map<String, String> r = new LinkedHashMap<>();
        Object o = null;
        try { o = file == null || file.length() > 20000 ? null : Json.parse(file); } catch (IllegalArgumentException e) { o = null; }   // not JSON: said below
        Object in = o instanceof Map ? ((Map<?, ?>) o).get("installed") : null;
        if (o instanceof Map && in == null && ((Map<?, ?>) o).get("web") != null) { r.put("why", "This file is for a website. At Google choose the type Desktop app."); return r; }
        if (!(in instanceof Map)) { r.put("why", "This is not the file from Google. Its name begins with client_secret and ends with .json."); return r; }
        String id = str(in, "client_id"), secret = str(in, "client_secret"), project = str(in, "project_id");
        if (!id.matches("[0-9A-Za-z-]{10,120}\\.apps\\.googleusercontent\\.com") || !secret.matches("[0-9A-Za-z_-]{0,100}") || !project.matches("[a-z0-9:.-]{0,60}")) { r.put("why", "The file from Google is not complete. Download it again."); return r; }
        r.put("id", id); r.put("secret", secret); r.put("project", project);
        return r;
    }
    private static String str(Object m, String k) { Object v = ((Map<?, ?>) m).get(k); return v instanceof String ? (String) v : ""; }

    /** 32 random bytes as the verifier or the state */
    public static String random(byte[] b) { if (b.length < 32) throw new IllegalArgumentException("32 bytes at least"); return Base64.getUrlEncoder().withoutPadding().encodeToString(b); }
    public static String challenge(String verifier) {
        try { return Base64.getUrlEncoder().withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII))); }
        catch (NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
    }
    public static String authUrl(String clientId, int port, String scopes, String state, String challenge) {
        return AUTH + "?" + form("client_id", clientId, "redirect_uri", back(port), "response_type", "code", "scope", scopes, "state", state, "code_challenge", challenge, "code_challenge_method", "S256",
            "access_type", "offline", "prompt", "consent", "include_granted_scopes", "true");
    }
    static String back(int port) { return "http://127.0.0.1:" + port; }
    public static String exchange(Map<String, String> client, String code, String verifier, int port) {
        return form("client_id", client.get("id"), "client_secret", client.get("secret"), "code", code, "code_verifier", verifier, "grant_type", "authorization_code", "redirect_uri", back(port));
    }
    public static String refresh(Map<String, String> client, String token) { return form("client_id", client.get("id"), "client_secret", client.get("secret"), "refresh_token", token, "grant_type", "refresh_token"); }
    public static String form(String... kv) {
        StringBuilder b = new StringBuilder();
        for (int i = 0; i + 1 < kv.length; i += 2) { if (kv[i + 1] == null || kv[i + 1].isEmpty()) continue; if (b.length() > 0) b.append('&'); b.append(kv[i]).append('=').append(URLEncoder.encode(kv[i + 1], StandardCharsets.UTF_8)); }
        return b.toString();
    }

    /** the first line the browser sends back ("GET /?state=…&code=… HTTP/1.1"): {code}, or {why}; null for a line that is not the answer (an icon) */
    public static Map<String, String> answer(String line, String state) {
        if (line == null || !line.startsWith("GET /") || line.length() > 8000) return null;
        String[] p = line.split(" "); int q = p[1].indexOf('?');
        if (q < 0) return null;
        Map<String, String> v = new LinkedHashMap<>();
        for (String x : p[1].substring(q + 1).split("&")) { int e = x.indexOf('='); if (e > 0) v.put(x.substring(0, e), dec(x.substring(e + 1))); }
        if (!v.containsKey("code") && !v.containsKey("error")) return null;
        Map<String, String> r = new LinkedHashMap<>();
        if (!MessageDigest.isEqual(String.valueOf(v.get("state")).getBytes(StandardCharsets.UTF_8), state.getBytes(StandardCharsets.UTF_8))) return null;   // another page knocked: not an answer to this sign-in
        if (v.containsKey("error")) { r.put("why", "access_denied".equals(v.get("error")) ? "You did not allow it at Google. Nothing was connected." : "Google said: " + v.get("error").replaceAll("[^A-Za-z_ ]", "") + "."); return r; }
        r.put("code", v.get("code"));
        return r;
    }
    private static String dec(String s) { try { return URLDecoder.decode(s, StandardCharsets.UTF_8); } catch (IllegalArgumentException e) { return ""; } }   // a broken escape is no value

    /** Google's answer to a code or a refresh: {access, refresh, scope, until} or {why}; what a refresh leaves out is kept from before */
    public static Map<String, Object> tokens(int http, String body, long now, Map<String, Object> before) {
        Map<String, Object> r = new LinkedHashMap<>(); Object o;
        try { o = Json.parse(body == null ? "" : body); } catch (IllegalArgumentException e) { o = null; }   // no JSON: said below
        if (!(o instanceof Map)) { r.put("why", http == 0 ? "Google could not be reached." : "Google's answer could not be read (" + http + ")."); return r; }
        Map<?, ?> m = (Map<?, ?>) o;
        if (http != 200 || !(m.get("access_token") instanceof String)) {
            String e = String.valueOf(m.get("error"));
            r.put("why", "invalid_grant".equals(e) ? "Google ended this sign-in. Sign in again." : "invalid_client".equals(e) ? "Google does not know this client file any more. Add a new one." : "Google refused the sign-in (" + e.replaceAll("[^A-Za-z_]", "") + ").");
            if ("invalid_grant".equals(e) || "invalid_client".equals(e)) r.put("ended", true);
            return r;
        }
        r.put("access", m.get("access_token")); r.put("until", (double) (now + 1000L * Math.max(0, (m.get("expires_in") instanceof Number ? ((Number) m.get("expires_in")).longValue() : 3600) - 60)));
        r.put("refresh", m.get("refresh_token") instanceof String ? m.get("refresh_token") : before == null ? "" : before.get("refresh"));
        r.put("scope", m.get("scope") instanceof String ? m.get("scope") : before == null ? "" : before.get("scope"));
        return r;
    }
}
