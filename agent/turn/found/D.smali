# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/D.smali, whole file (lines 1-143)
.class public final Lcom/meridian/shell/D;
.super Ljava/lang/Object;
.source "SourceFile"

# interfaces
.implements Lcom/meridian/shell/agent/AgentEvents;


# instance fields
.field public final a:Ljava/lang/StringBuilder;

.field public b:J

.field public final synthetic c:Lcom/meridian/shell/E;


# direct methods
.method public constructor <init>(Lcom/meridian/shell/E;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/D;->c:Lcom/meridian/shell/E;

    new-instance p1, Ljava/lang/StringBuilder;

    invoke-direct {p1}, Ljava/lang/StringBuilder;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/D;->a:Ljava/lang/StringBuilder;

    return-void
.end method


# virtual methods
.method public final cancelled()Z
    .locals 1

    iget-object v0, p0, Lcom/meridian/shell/D;->c:Lcom/meridian/shell/E;

    iget-object v0, v0, Lcom/meridian/shell/E;->c:Ljava/util/concurrent/atomic/AtomicBoolean;

    invoke-virtual {v0}, Ljava/util/concurrent/atomic/AtomicBoolean;->get()Z

    move-result v0

    return v0
.end method

.method public final status(Ljava/lang/String;)V
    .locals 4

    iget-object v0, p0, Lcom/meridian/shell/D;->c:Lcom/meridian/shell/E;

    iget-object v1, v0, Lcom/meridian/shell/E;->d:Lcom/meridian/shell/MainActivity$Deck;

    iget-object v1, v1, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v0, v0, Lcom/meridian/shell/E;->b:Ljava/lang/String;

    const-string v2, "text"

    const-string v3, "id"

    filled-new-array {v3, v0, v2, p1}, [Ljava/lang/Object;

    move-result-object p1

    sget-object v0, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    const-string v0, "agent-status"

    invoke-virtual {v1, v0, p1}, Lcom/meridian/shell/MainActivity;->t(Ljava/lang/String;[Ljava/lang/Object;)V

    return-void
.end method

.method public final token(Ljava/lang/String;)V
    .locals 7

    iget-object v0, p0, Lcom/meridian/shell/D;->a:Ljava/lang/StringBuilder;

    invoke-virtual {v0, p1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-static {}, Ljava/lang/System;->currentTimeMillis()J

    move-result-wide v1

    iget-wide v3, p0, Lcom/meridian/shell/D;->b:J

    sub-long v3, v1, v3

    const-wide/16 v5, 0x3c

    cmp-long p1, v3, v5

    if-gtz p1, :cond_0

    invoke-virtual {v0}, Ljava/lang/StringBuilder;->length()I

    move-result p1

    const/16 v3, 0x100

    if-le p1, v3, :cond_1

    :cond_0
    iput-wide v1, p0, Lcom/meridian/shell/D;->b:J

    iget-object p1, p0, Lcom/meridian/shell/D;->c:Lcom/meridian/shell/E;

    iget-object v1, p1, Lcom/meridian/shell/E;->d:Lcom/meridian/shell/MainActivity$Deck;

    iget-object v1, v1, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object p1, p1, Lcom/meridian/shell/E;->b:Ljava/lang/String;

    const-string v2, "text"

    invoke-virtual {v0}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v3

    const-string v4, "id"

    filled-new-array {v4, p1, v2, v3}, [Ljava/lang/Object;

    move-result-object p1

    sget-object v2, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    const-string v2, "agent-token"

    invoke-virtual {v1, v2, p1}, Lcom/meridian/shell/MainActivity;->t(Ljava/lang/String;[Ljava/lang/Object;)V

    const/4 p1, 0x0

    invoke-virtual {v0, p1}, Ljava/lang/StringBuilder;->setLength(I)V

    :cond_1
    return-void
.end method
