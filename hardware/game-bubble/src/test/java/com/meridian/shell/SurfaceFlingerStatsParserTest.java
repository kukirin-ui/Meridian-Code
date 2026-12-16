package com.meridian.shell;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public final class SurfaceFlingerStatsParserTest {
    @Test public void selectsExactPackageLayerAndIgnoresSimilarPackageNames() {
        String dump = "layerName = SurfaceView[com.example.game/com.example.game.MainActivity]@0(BLAST)#12\n"
            + "totalFrames = 120\n"
            + "averageFPS = 59.94\n"
            + "layerName = SurfaceView[com.example.game.extra/com.example.game.extra.MainActivity]@0(BLAST)#13\n"
            + "totalFrames = 120\n"
            + "averageFPS = 120.0\n";
        assertEquals(59.94d, SurfaceFlingerStatsParser.fps(dump, "com.example.game"), 0.001d);
    }

    @Test public void rejectsAmbiguousRenderLayers() {
        String dump = "layerName = SurfaceView[com.example.game/com.example.game.MainActivity]@0(BLAST)#12\n"
            + "totalFrames = 120\n"
            + "averageFPS = 60.0\n"
            + "layerName = BLASTBufferQueue(com.example.game/com.example.game.MainActivity#13)\n"
            + "totalFrames = 120\n"
            + "averageFPS = 90.0\n";
        assertNull(SurfaceFlingerStatsParser.fps(dump, "com.example.game"));
    }

    @Test public void rejectsEmptyOrUnmeasuredLayer() {
        assertNull(SurfaceFlingerStatsParser.fps("", "com.example.game"));
        assertNull(SurfaceFlingerStatsParser.fps("layerName = SurfaceView[com.example.game/a]\ntotalFrames = 0\naverageFPS = 60.0\n", "com.example.game"));
        assertNull(SurfaceFlingerStatsParser.fps("layerName = SurfaceView[com.example.game/a]\ntotalFrames = 120\naverageFPS = NaN\n", "com.example.game"));
    }

    @Test public void validatesPackageAndLayerBoundaries() {
        String dump = "layerName = SurfaceView[notcom.example.game/com.other.Main]@0\ntotalFrames = 120\naverageFPS = 60.0\n";
        assertNull(SurfaceFlingerStatsParser.fps(dump, "com.example.game"));
        assertNull(SurfaceFlingerStatsParser.fps(dump, "../com.example.game"));
    }
}
