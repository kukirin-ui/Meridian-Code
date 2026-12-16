package com.meridian.shell;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public final class FrameStatsParserTest {
    private static final String LEGACY_HEADER =
        "Flags,IntendedVsync,Vsync,OldestInputEvent,NewestInputEvent,HandleInputStart,AnimationStart,PerformTraversalsStart,DrawStart,SyncQueued,SyncStart,IssueDrawCommandsStart,SwapBuffers,FrameCompleted";

    @Test public void readsLegacyFrameCompletedColumnByItsHeader() {
        String data = "---PROFILEDATA---\n" + LEGACY_HEADER + "\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,900000000,1000000000\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,916666667,1016666667\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,933333334,1033333334\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,950000001,1050000001\n";
        assertEquals(60d, FrameStatsParser.fps(data), 0.2d);
    }

    @Test public void readsFrameTimelineWhenColumnPositionChanges() {
        String data = "---PROFILEDATA---\n"
            + "A,B,C,D,E,F,G,H,I,J,K,L,M,N,O,P,FrameCompleted\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1000000000\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1016666667\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1033333334\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,1050000001\n";
        assertEquals(60d, FrameStatsParser.fps(data), 0.2d);
    }

    @Test public void ignoresInvalidRowsAndRejectsMissingHeader() {
        String data = "---PROFILEDATA---\n" + LEGACY_HEADER + "\n"
            + "bad,row\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,1000000000\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,not-a-time\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,1016666667\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,1033333334\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,1050000001\n";
        assertEquals(60d, FrameStatsParser.fps(data), 0.2d);
        assertNull(FrameStatsParser.fps("---PROFILEDATA---\nFlags,SwapBuffers\n0,1000000000\n"));
    }

    @Test public void rejectsTooFewOrNonIncreasingSamples() {
        String data = "---PROFILEDATA---\n" + LEGACY_HEADER + "\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,1000000000\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,1000000000\n"
            + "0,0,0,0,0,0,0,0,0,0,0,0,0,999999999\n";
        assertNull(FrameStatsParser.fps(data));
    }
}
