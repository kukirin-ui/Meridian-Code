# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/ParallelReply.smali, whole file (lines 1-255)
.class public final Lcom/meridian/shell/agent/ParallelReply;
.super Landroid/content/BroadcastReceiver;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/MemberClasses;
    value = {
        Lcom/meridian/shell/agent/ParallelReply$Slot;,
        Lcom/meridian/shell/agent/ParallelReply$Result;
    }
.end annotation


# static fields
.field static final EXTRA_REQUEST:Ljava/lang/String; = "meridian_request"

.field private static final WAITING:Ljava/util/concurrent/ConcurrentHashMap;
    .annotation system Ldalvik/annotation/Signature;
        value = {
            "Ljava/util/concurrent/ConcurrentHashMap<",
            "Ljava/lang/String;",
            "Lcom/meridian/shell/agent/ParallelReply$Slot;",
            ">;"
        }
    .end annotation
.end field


# direct methods
.method static constructor <clinit>()V
    .locals 1

    new-instance v0, Ljava/util/concurrent/ConcurrentHashMap;

    invoke-direct {v0}, Ljava/util/concurrent/ConcurrentHashMap;-><init>()V

    sput-object v0, Lcom/meridian/shell/agent/ParallelReply;->WAITING:Ljava/util/concurrent/ConcurrentHashMap;

    return-void
.end method

.method public constructor <init>()V
    .locals 0

    invoke-direct {p0}, Landroid/content/BroadcastReceiver;-><init>()V

    return-void
.end method

.method public static await(Ljava/lang/String;J)Lcom/meridian/shell/agent/ParallelReply$Result;
    .locals 5

    sget-object v0, Lcom/meridian/shell/agent/ParallelReply;->WAITING:Ljava/util/concurrent/ConcurrentHashMap;

    invoke-virtual {v0, p0}, Ljava/util/concurrent/ConcurrentHashMap;->get(Ljava/lang/Object;)Ljava/lang/Object;

    move-result-object v1

    check-cast v1, Lcom/meridian/shell/agent/ParallelReply$Slot;

    const/4 v2, 0x0

    if-nez v1, :cond_0

    return-object v2

    :cond_0
    :try_start_0
    iget-object v3, v1, Lcom/meridian/shell/agent/ParallelReply$Slot;->done:Ljava/util/concurrent/CountDownLatch;

    sget-object v4, Ljava/util/concurrent/TimeUnit;->MILLISECONDS:Ljava/util/concurrent/TimeUnit;

    invoke-virtual {v3, p1, p2, v4}, Ljava/util/concurrent/CountDownLatch;->await(JLjava/util/concurrent/TimeUnit;)Z
    :try_end_0
    .catch Ljava/lang/InterruptedException; {:try_start_0 .. :try_end_0} :catch_0
    .catchall {:try_start_0 .. :try_end_0} :catchall_0

    invoke-virtual {v0, p0}, Ljava/util/concurrent/ConcurrentHashMap;->remove(Ljava/lang/Object;)Ljava/lang/Object;

    goto :goto_0

    :catchall_0
    move-exception p1

    goto :goto_2

    :catch_0
    :try_start_1
    invoke-static {}, Ljava/lang/Thread;->currentThread()Ljava/lang/Thread;

    move-result-object p1

    invoke-virtual {p1}, Ljava/lang/Thread;->interrupt()V
    :try_end_1
    .catchall {:try_start_1 .. :try_end_1} :catchall_0

    sget-object p1, Lcom/meridian/shell/agent/ParallelReply;->WAITING:Ljava/util/concurrent/ConcurrentHashMap;

    invoke-virtual {p1, p0}, Ljava/util/concurrent/ConcurrentHashMap;->remove(Ljava/lang/Object;)Ljava/lang/Object;

    :goto_0
    iget-boolean p0, v1, Lcom/meridian/shell/agent/ParallelReply$Slot;->cancelled:Z

    if-eqz p0, :cond_1

    goto :goto_1

    :cond_1
    iget-object v2, v1, Lcom/meridian/shell/agent/ParallelReply$Slot;->result:Lcom/meridian/shell/agent/ParallelReply$Result;

    :goto_1
    return-object v2

    :goto_2
    sget-object p2, Lcom/meridian/shell/agent/ParallelReply;->WAITING:Ljava/util/concurrent/ConcurrentHashMap;

    invoke-virtual {p2, p0}, Ljava/util/concurrent/ConcurrentHashMap;->remove(Ljava/lang/Object;)Ljava/lang/Object;

    throw p1
.end method

.method public static cancelAll()V
    .locals 3

    sget-object v0, Lcom/meridian/shell/agent/ParallelReply;->WAITING:Ljava/util/concurrent/ConcurrentHashMap;

    invoke-virtual {v0}, Ljava/util/concurrent/ConcurrentHashMap;->values()Ljava/util/Collection;

    move-result-object v0

    invoke-interface {v0}, Ljava/util/Collection;->iterator()Ljava/util/Iterator;

    move-result-object v0

    :goto_0
    invoke-interface {v0}, Ljava/util/Iterator;->hasNext()Z

    move-result v1

    if-eqz v1, :cond_0

    invoke-interface {v0}, Ljava/util/Iterator;->next()Ljava/lang/Object;

    move-result-object v1

    check-cast v1, Lcom/meridian/shell/agent/ParallelReply$Slot;

    const/4 v2, 0x1

    iput-boolean v2, v1, Lcom/meridian/shell/agent/ParallelReply$Slot;->cancelled:Z

    iget-object v1, v1, Lcom/meridian/shell/agent/ParallelReply$Slot;->done:Ljava/util/concurrent/CountDownLatch;

    invoke-virtual {v1}, Ljava/util/concurrent/CountDownLatch;->countDown()V

    goto :goto_0

    :cond_0
    return-void
.end method

.method public static register(Ljava/lang/String;)V
    .locals 3

    sget-object v0, Lcom/meridian/shell/agent/ParallelReply;->WAITING:Ljava/util/concurrent/ConcurrentHashMap;

    new-instance v1, Lcom/meridian/shell/agent/ParallelReply$Slot;

    const/4 v2, 0x0

    invoke-direct {v1, v2}, Lcom/meridian/shell/agent/ParallelReply$Slot;-><init>(I)V

    invoke-virtual {v0, p0, v1}, Ljava/util/concurrent/ConcurrentHashMap;->put(Ljava/lang/Object;Ljava/lang/Object;)Ljava/lang/Object;

    return-void
.end method


# virtual methods
.method public onReceive(Landroid/content/Context;Landroid/content/Intent;)V
    .locals 5

    const-string p1, "meridian_request"

    invoke-virtual {p2, p1}, Landroid/content/Intent;->getStringExtra(Ljava/lang/String;)Ljava/lang/String;

    move-result-object p1

    if-nez p1, :cond_0

    const/4 p1, 0x0

    goto :goto_0

    :cond_0
    sget-object v0, Lcom/meridian/shell/agent/ParallelReply;->WAITING:Ljava/util/concurrent/ConcurrentHashMap;

    invoke-virtual {v0, p1}, Ljava/util/concurrent/ConcurrentHashMap;->get(Ljava/lang/Object;)Ljava/lang/Object;

    move-result-object p1

    check-cast p1, Lcom/meridian/shell/agent/ParallelReply$Slot;

    :goto_0
    if-nez p1, :cond_1

    return-void

    :cond_1
    const-string v0, "output"

    invoke-virtual {p2, v0}, Landroid/content/Intent;->getStringExtra(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v0

    const-string v1, "command"

    invoke-virtual {p2, v1}, Landroid/content/Intent;->getStringExtra(Ljava/lang/String;)Ljava/lang/String;

    move-result-object v1

    new-instance v2, Lcom/meridian/shell/agent/ParallelReply$Result;

    const-string v3, "exit"

    const/4 v4, -0x1

    invoke-virtual {p2, v3, v4}, Landroid/content/Intent;->getIntExtra(Ljava/lang/String;I)I

    move-result p2

    const-string v3, ""

    if-nez v0, :cond_2

    move-object v0, v3

    :cond_2
    if-nez v1, :cond_3

    move-object v1, v3

    :cond_3
    invoke-direct {v2, p2, v0, v1}, Lcom/meridian/shell/agent/ParallelReply$Result;-><init>(ILjava/lang/String;Ljava/lang/String;)V

    iput-object v2, p1, Lcom/meridian/shell/agent/ParallelReply$Slot;->result:Lcom/meridian/shell/agent/ParallelReply$Result;

    iget-object p1, p1, Lcom/meridian/shell/agent/ParallelReply$Slot;->done:Ljava/util/concurrent/CountDownLatch;

    invoke-virtual {p1}, Ljava/util/concurrent/CountDownLatch;->countDown()V

    return-void
.end method
