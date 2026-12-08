# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentTurnPolicy$TurnProgress.smali, whole file (lines 1-39)
.class public final Lcom/meridian/shell/agent/AgentTurnPolicy$TurnProgress;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/AgentTurnPolicy;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x19
    name = "TurnProgress"
.end annotation


# instance fields
.field public artifactCreated:Z

.field public costCapped:Z

.field public freePlanRoundsUsed:I

.field public nudged:Z

.field public terminalStarted:Z

.field public toolRounds:I


# direct methods
.method public constructor <init>()V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    return-void
.end method
