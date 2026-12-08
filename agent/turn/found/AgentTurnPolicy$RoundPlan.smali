# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentTurnPolicy$RoundPlan.smali, whole file (lines 1-57)
.class public final Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/AgentTurnPolicy;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x19
    name = "RoundPlan"
.end annotation


# instance fields
.field public final terminal:Z

.field public final terminalDirective:Ljava/lang/String;

.field public final toolNames:Ljava/util/List;
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "Ljava/util/List<",
            "Ljava/lang/String;",
            ">;"
        }
    .end annotation
.end field


# direct methods
.method public constructor <init>(Ljava/util/List;ZLjava/lang/String;)V
    .locals 0
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "(",
            "Ljava/util/List<",
            "Ljava/lang/String;",
            ">;Z",
            "Ljava/lang/String;",
            ")V"
        }
    .end annotation

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->toolNames:Ljava/util/List;

    iput-boolean p2, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->terminal:Z

    iput-object p3, p0, Lcom/meridian/shell/agent/AgentTurnPolicy$RoundPlan;->terminalDirective:Ljava/lang/String;

    return-void
.end method
