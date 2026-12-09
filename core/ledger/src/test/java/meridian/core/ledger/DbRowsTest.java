package meridian.core.ledger;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.concurrent.atomic.AtomicLong;

import org.junit.Test;

import meridian.library.testdb.PyDb;

/** The ledger on a real SQLite, in the table the old Core used: a chain written there checks, and a changed record breaks it. */
public class DbRowsTest {
    @Test public void chainInTheMindDatabase() throws Exception {
        try (PyDb db = new PyDb()) {
            AtomicLong t = new AtomicLong(1000), n = new AtomicLong();
            Ledger l = new Ledger(new DbRows(db), t::incrementAndGet, () -> "id-" + n.incrementAndGet());
            l.start();
            l.append("knowledge.put", "chat", "card:x", "OBSERVED", "a reason / with a slash");
            l.append("trust.move", "core", "card:x", "OBSERVED->VERIFIED", "r".repeat(500));
            Ledger.Verdict v = l.verify();
            assertTrue(v.ok); assertEquals(3, v.checked);
            db.exec("UPDATE trust SET reason='changed' WHERE event='knowledge.put'");
            assertTrue(!new Ledger(new DbRows(db), t::incrementAndGet, () -> "id-" + n.incrementAndGet()).verify().ok);
        }
    }
}
