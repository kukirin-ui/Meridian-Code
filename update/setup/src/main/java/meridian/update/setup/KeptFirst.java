package meridian.update.setup;

/**
 * Where Core gets what it once downloaded. An update keeps Core's files, so nothing is fetched. A Core that was removed and
 * installed again has lost them, but Termux kept a copy (Vault), and a new Core may not ask Termux until its owner allows it:
 * without this rule it took 435 MB from the internet in that moment, with the copy lying on the same phone.
 */
public enum KeptFirst {
    /** it is all here */ NOTHING,
    /** Termux may be asked now: its copy first, the internet for what it does not have */ TERMUX,
    /** Termux is on the phone but does not take Core's commands yet: wait for that, a copy may be there */ WAIT,
    /** no Termux, so no copy */ INTERNET;

    public static KeptFirst from(boolean allHere, boolean termuxInstalled, boolean termuxTakesCommands) {
        return allHere ? NOTHING : !termuxInstalled ? INTERNET : termuxTakesCommands ? TERMUX : WAIT;
    }
}
