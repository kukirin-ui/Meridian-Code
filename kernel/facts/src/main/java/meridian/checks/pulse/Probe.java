package meridian.checks.pulse;

import java.util.List;

/**
 * A station's look at itself. It reports every fact of its station, each time all of them: a fact it no longer
 * reports is gone from the Board. It looks at reality (files, apps, permissions, versions, a port's answer), never at a
 * flag it or anyone else remembered.
 *
 * It must be cheap: no download, no install, no start of anything. A look that needs Termux uses the newest inventory
 * Termux gave, and says how old it is. The station names its probe in station.json ("probe": the class); Core makes it
 * with a constructor that takes Android's Context, or none.
 */
public interface Probe {
    /** the station it speaks for (voice/aurora); every fact it reports starts with this and a colon */
    String owner();

    /** how long a look stays good: a reader newer than this gets the Board as it is, an older one makes it look again */
    long maxAgeMs();

    /** the facts now; throwing is allowed and is itself shown on the Board as a failed check */
    List<Fact.Draft> look() throws Exception;
}
