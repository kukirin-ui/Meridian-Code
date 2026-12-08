# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentTurnPolicy$After.smali, whole file (lines 1-148)
.class public final enum Lcom/meridian/shell/agent/AgentTurnPolicy$After;
.super Ljava/lang/Enum;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingClass;
    value = Lcom/meridian/shell/agent/AgentTurnPolicy;
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x4019
    name = "After"
.end annotation

.annotation system Ldalvik/annotation/Signature;
    value = {
        "Ljava/lang/Enum<",
        "Lcom/meridian/shell/agent/AgentTurnPolicy$After;",
        ">;"
    }
.end annotation


# static fields
.field private static final synthetic $VALUES:[Lcom/meridian/shell/agent/AgentTurnPolicy$After;

.field public static final enum FINISH:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

.field public static final enum NUDGE_ONCE:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

.field public static final enum RUN_CALLS:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

.field public static final enum START_TERMINAL:Lcom/meridian/shell/agent/AgentTurnPolicy$After;


# direct methods
.method private static synthetic $values()[Lcom/meridian/shell/agent/AgentTurnPolicy$After;
    .locals 4

    sget-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->RUN_CALLS:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    sget-object v1, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->NUDGE_ONCE:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    sget-object v2, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->START_TERMINAL:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    sget-object v3, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->FINISH:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    filled-new-array {v0, v1, v2, v3}, [Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    move-result-object v0

    return-object v0
.end method

.method static constructor <clinit>()V
    .locals 3

    new-instance v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    const-string v1, "RUN_CALLS"

    const/4 v2, 0x0

    invoke-direct {v0, v1, v2}, Lcom/meridian/shell/agent/AgentTurnPolicy$After;-><init>(Ljava/lang/String;I)V

    sput-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->RUN_CALLS:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    new-instance v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    const-string v1, "NUDGE_ONCE"

    const/4 v2, 0x1

    invoke-direct {v0, v1, v2}, Lcom/meridian/shell/agent/AgentTurnPolicy$After;-><init>(Ljava/lang/String;I)V

    sput-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->NUDGE_ONCE:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    new-instance v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    const-string v1, "START_TERMINAL"

    const/4 v2, 0x2

    invoke-direct {v0, v1, v2}, Lcom/meridian/shell/agent/AgentTurnPolicy$After;-><init>(Ljava/lang/String;I)V

    sput-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->START_TERMINAL:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    new-instance v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    const-string v1, "FINISH"

    const/4 v2, 0x3

    invoke-direct {v0, v1, v2}, Lcom/meridian/shell/agent/AgentTurnPolicy$After;-><init>(Ljava/lang/String;I)V

    sput-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->FINISH:Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    invoke-static {}, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->$values()[Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    move-result-object v0

    sput-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->$VALUES:[Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    return-void
.end method

.method private constructor <init>(Ljava/lang/String;I)V
    .locals 0
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "()V"
        }
    .end annotation

    invoke-direct {p0, p1, p2}, Ljava/lang/Enum;-><init>(Ljava/lang/String;I)V

    return-void
.end method

.method public static valueOf(Ljava/lang/String;)Lcom/meridian/shell/agent/AgentTurnPolicy$After;
    .locals 1

    const-class v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    invoke-static {v0, p0}, Ljava/lang/Enum;->valueOf(Ljava/lang/Class;Ljava/lang/String;)Ljava/lang/Enum;

    move-result-object p0

    check-cast p0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    return-object p0
.end method

.method public static values()[Lcom/meridian/shell/agent/AgentTurnPolicy$After;
    .locals 1

    sget-object v0, Lcom/meridian/shell/agent/AgentTurnPolicy$After;->$VALUES:[Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    invoke-virtual {v0}, [Lcom/meridian/shell/agent/AgentTurnPolicy$After;->clone()Ljava/lang/Object;

    move-result-object v0

    check-cast v0, [Lcom/meridian/shell/agent/AgentTurnPolicy$After;

    return-object v0
.end method
