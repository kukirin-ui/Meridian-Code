package meridian.library.testdb;

import meridian.kernel.db.Db;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.Writer;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import meridian.kernel.json.Json;

/** A real SQLite with FTS5 for the tests: Python's sqlite3 in a child process, one JSON line per statement. */
public final class PyDb implements Db, AutoCloseable {
    /* whole numbers travel as text both ways, so a 64-bit SimHash stays exact (JSON numbers are doubles) */
    static final String PY = "import sys,json,sqlite3\n"
        + "c=sqlite3.connect(sys.argv[1] if len(sys.argv)>1 else ':memory:', isolation_level=None)\n"
        + "def o(x): return {'i':str(x)} if isinstance(x,int) and not isinstance(x,bool) else x\n"
        + "def a(x): return int(x['i']) if isinstance(x,dict) else x\n"
        + "for line in sys.stdin:\n"
        + "  q=json.loads(line)\n"
        + "  try:\n"
        + "    cur=c.execute(q['sql'],[a(x) for x in q['args']]); cols=[d[0] for d in cur.description] if cur.description else []\n"
        + "    print(json.dumps({'rows':[{k:o(v) for k,v in zip(cols,r)} for r in cur.fetchall()]})); c.commit()\n"
        + "  except Exception as e: print(json.dumps({'error':str(e)}))\n"
        + "  sys.stdout.flush()\n";
    final Process p; final Writer w; final BufferedReader r;

    public PyDb() throws Exception { this(null); }

    /** a real SQLite file (path), or a database in memory (null); statements run one by one, each on its own */
    public PyDb(String path) throws Exception {
        p = (path == null ? new ProcessBuilder("python3", "-I", "-c", PY) : new ProcessBuilder("python3", "-I", "-c", PY, path)).redirectErrorStream(true).start();
        w = new OutputStreamWriter(p.getOutputStream(), StandardCharsets.UTF_8); r = new BufferedReader(new InputStreamReader(p.getInputStream(), StandardCharsets.UTF_8));
    }

    @SuppressWarnings("unchecked")
    Map<String, Object> call(String sql, Object[] args) {
        try {
            StringBuilder line = new StringBuilder("{\"sql\":").append(Json.json(sql)).append(",\"args\":[");
            for (int i = 0; i < args.length; i++) {
                Object x = args[i]; if (i > 0) line.append(',');
                if (x instanceof Long || x instanceof Integer) line.append("{\"i\":\"").append(x).append("\"}");
                else if (x instanceof Double) line.append(Double.toString((Double) x));
                else line.append(Json.json(x));
            }
            w.write(line.append("]}\n").toString()); w.flush();
            Map<String, Object> o = (Map<String, Object>) Json.parse(r.readLine());
            if (o.containsKey("error")) throw new IllegalStateException(o.get("error") + " :: " + sql);
            for (Object row : (List<Object>) o.get("rows"))
                for (Map.Entry<String, Object> e : ((Map<String, Object>) row).entrySet())
                    if (e.getValue() instanceof Map) e.setValue(Long.parseLong((String) ((Map<String, Object>) e.getValue()).get("i")));
            return o;
        } catch (RuntimeException e) { throw e; } catch (Exception e) { throw new IllegalStateException(e); }
    }
    @Override public void exec(String sql, Object... args) { call(sql, args); }
    @SuppressWarnings("unchecked")
    @Override public List<Map<String, Object>> rows(String sql, Object... args) { return (List<Map<String, Object>>) call(sql, args).get("rows"); }
    @Override public void close() { p.destroy(); }
}
