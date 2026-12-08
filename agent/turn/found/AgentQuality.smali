# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentQuality.smali, whole file (lines 1-154)
.class public final Lcom/meridian/shell/agent/AgentQuality;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/MemberClasses;
    value = {
        Lcom/meridian/shell/agent/AgentQuality$Mode;,
        Lcom/meridian/shell/agent/AgentQuality$Resolved;
    }
.end annotation


# direct methods
.method private constructor <init>()V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    return-void
.end method

.method public static parse(Ljava/lang/String;)Lcom/meridian/shell/agent/AgentQuality$Mode;
    .locals 1

    if-nez p0, :cond_0

    sget-object p0, Lcom/meridian/shell/agent/AgentQuality$Mode;->BALANCED:Lcom/meridian/shell/agent/AgentQuality$Mode;

    return-object p0

    :cond_0
    invoke-virtual {p0}, Ljava/lang/String;->toLowerCase()Ljava/lang/String;

    move-result-object p0

    invoke-virtual {p0}, Ljava/lang/Object;->getClass()Ljava/lang/Class;

    const-string v0, "max"

    invoke-virtual {p0, v0}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v0

    if-nez v0, :cond_2

    const-string v0, "fast"

    invoke-virtual {p0, v0}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result p0

    if-nez p0, :cond_1

    sget-object p0, Lcom/meridian/shell/agent/AgentQuality$Mode;->BALANCED:Lcom/meridian/shell/agent/AgentQuality$Mode;

    return-object p0

    :cond_1
    sget-object p0, Lcom/meridian/shell/agent/AgentQuality$Mode;->FAST:Lcom/meridian/shell/agent/AgentQuality$Mode;

    return-object p0

    :cond_2
    sget-object p0, Lcom/meridian/shell/agent/AgentQuality$Mode;->MAX:Lcom/meridian/shell/agent/AgentQuality$Mode;

    return-object p0
.end method

.method public static resolve(Lcom/meridian/shell/agent/AgentQuality$Mode;ID)Lcom/meridian/shell/agent/AgentQuality$Resolved;
    .locals 14

    move v0, p1

    invoke-virtual {p0}, Ljava/lang/Enum;->ordinal()I

    move-result v1

    const/4 v2, 0x4

    if-eqz v1, :cond_1

    const/4 v3, 0x2

    if-eq v1, v3, :cond_0

    new-instance v1, Lcom/meridian/shell/agent/AgentQuality$Resolved;

    const/16 v3, 0x18

    invoke-static {v3, p1}, Ljava/lang/Math;->min(II)I

    move-result v0

    invoke-static {v2, v0}, Ljava/lang/Math;->max(II)I

    move-result v6

    const/4 v7, 0x0

    move-object v4, v1

    move-object v5, p0

    move-wide/from16 v8, p2

    invoke-direct/range {v4 .. v9}, Lcom/meridian/shell/agent/AgentQuality$Resolved;-><init>(Lcom/meridian/shell/agent/AgentQuality$Mode;IZD)V

    return-object v1

    :cond_0
    new-instance v0, Lcom/meridian/shell/agent/AgentQuality$Resolved;

    const/16 v10, 0x18

    const/4 v11, 0x1

    move-object v8, v0

    move-object v9, p0

    move-wide/from16 v12, p2

    invoke-direct/range {v8 .. v13}, Lcom/meridian/shell/agent/AgentQuality$Resolved;-><init>(Lcom/meridian/shell/agent/AgentQuality$Mode;IZD)V

    return-object v0

    :cond_1
    new-instance v7, Lcom/meridian/shell/agent/AgentQuality$Resolved;

    const/16 v1, 0x8

    invoke-static {v2, p1}, Ljava/lang/Math;->max(II)I

    move-result v0

    invoke-static {v1, v0}, Ljava/lang/Math;->min(II)I

    move-result v3

    const/4 v4, 0x0

    move-object v1, v7

    move-object v2, p0

    move-wide/from16 v5, p2

    invoke-direct/range {v1 .. v6}, Lcom/meridian/shell/agent/AgentQuality$Resolved;-><init>(Lcom/meridian/shell/agent/AgentQuality$Mode;IZD)V

    return-object v7
.end method
