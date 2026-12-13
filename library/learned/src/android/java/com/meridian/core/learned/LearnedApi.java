package com.meridian.core.learned;

import android.content.Context;

import com.meridian.core.data.FamilyDataProvider;
import com.meridian.core.mind.AndroidDb;
import meridian.library.mind.Split;
import com.meridian.core.mind.MindApi;

import meridian.bus.ports.Namespace;
import meridian.library.learned.LearnedCards;

/**
 * The learned cards in Core: FamilyDataProvider keeps namespace learned.c in the Mind's database (LearnedCards), a refusal
 * is a ledger record, a change refreshes the mirror, and the cards answer Core's one search (mind.query).
 */
public final class LearnedApi {
    private LearnedApi() { }
    private static LearnedCards cards;

    public static synchronized LearnedCards cards(Context app) {
        if (cards == null) cards = new LearnedCards(AndroidDb.get(app, Split.LEARNING), FamilyDataProvider::tick, (e, a, s, d, r) -> MindApi.recorder().record(e, a, s, d, r), MindApi::changed);
        return cards;
    }

    public static void install(final Context app) {
        FamilyDataProvider.own(new FamilyDataProvider.Owner() {
            @Override public boolean owns(String ns) { return LearnedCards.owns(ns); }
            @Override public Namespace store(Context ctx) { return cards(app).store(); }
        });
        MindApi.addSearch((ctx, q, limit, kinds) -> cards(app).hits(MindApi.mind(app), q, limit, kinds));
    }
}
