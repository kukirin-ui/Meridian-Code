# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/E.smali, whole file (lines 1-154)
.class public final Lcom/meridian/shell/E;
.super Ljava/lang/Object;
.source "SourceFile"

# interfaces
.implements Ljava/lang/Runnable;


# instance fields
.field public final synthetic a:Ljava/lang/String;

.field public final synthetic b:Ljava/lang/String;

.field public final synthetic c:Ljava/util/concurrent/atomic/AtomicBoolean;

.field public final synthetic d:Lcom/meridian/shell/MainActivity$Deck;


# direct methods
.method public constructor <init>(Lcom/meridian/shell/MainActivity$Deck;Ljava/lang/String;Ljava/lang/String;Ljava/util/concurrent/atomic/AtomicBoolean;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/E;->d:Lcom/meridian/shell/MainActivity$Deck;

    iput-object p2, p0, Lcom/meridian/shell/E;->a:Ljava/lang/String;

    iput-object p3, p0, Lcom/meridian/shell/E;->b:Ljava/lang/String;

    iput-object p4, p0, Lcom/meridian/shell/E;->c:Ljava/util/concurrent/atomic/AtomicBoolean;

    return-void
.end method


# virtual methods
.method public final run()V
    .locals 9

    const-string v0, "id"

    const-string v1, "agent-done"

    iget-object v2, p0, Lcom/meridian/shell/E;->b:Ljava/lang/String;

    iget-object v3, p0, Lcom/meridian/shell/E;->d:Lcom/meridian/shell/MainActivity$Deck;

    :try_start_0
    iget-object v4, v3, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    invoke-static {v4}, Lcom/meridian/shell/MainActivity;->a(Lcom/meridian/shell/MainActivity;)Lcom/meridian/shell/agent/AgentExecutor;

    move-result-object v4

    iget-object v5, v3, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v6, p0, Lcom/meridian/shell/E;->a:Ljava/lang/String;

    invoke-static {v5, v6}, Lcom/meridian/shell/MainActivity;->m(Lcom/meridian/shell/MainActivity;Ljava/lang/String;)Ljava/lang/String;

    move-result-object v5

    new-instance v6, Lcom/meridian/shell/D;

    invoke-direct {v6, p0}, Lcom/meridian/shell/D;-><init>(Lcom/meridian/shell/E;)V

    invoke-virtual {v4, v5, v6}, Lcom/meridian/shell/agent/AgentExecutor;->runTurn(Ljava/lang/String;Lcom/meridian/shell/agent/AgentEvents;)Ljava/lang/String;

    move-result-object v4
    :try_end_0
    .catchall {:try_start_0 .. :try_end_0} :catchall_0

    iget-object v5, v3, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    :goto_0
    iget-object v5, v5, Lcom/meridian/shell/MainActivity;->h:Ljava/util/concurrent/ConcurrentHashMap;

    invoke-virtual {v5, v2}, Ljava/util/concurrent/ConcurrentHashMap;->remove(Ljava/lang/Object;)Ljava/lang/Object;

    goto :goto_1

    :catchall_0
    :try_start_1
    const-string v4, "{\"ok\":false,\"error\":\"fail\",\"message\":\"agent crashed\"}"
    :try_end_1
    .catchall {:try_start_1 .. :try_end_1} :catchall_1

    iget-object v5, v3, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    goto :goto_0

    :goto_1
    :try_start_2
    iget-object v5, v3, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    new-instance v6, Lorg/json/JSONObject;

    invoke-direct {v6}, Lorg/json/JSONObject;-><init>()V

    const-string v7, "type"

    invoke-virtual {v6, v7, v1}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v6

    invoke-virtual {v6, v0, v2}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v6

    const-string v7, "result"

    new-instance v8, Lorg/json/JSONObject;

    invoke-direct {v8, v4}, Lorg/json/JSONObject;-><init>(Ljava/lang/String;)V

    invoke-virtual {v6, v7, v8}, Lorg/json/JSONObject;->put(Ljava/lang/String;Ljava/lang/Object;)Lorg/json/JSONObject;

    move-result-object v4

    sget-object v6, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v5, v4}, Lcom/meridian/shell/MainActivity;->s(Lorg/json/JSONObject;)V
    :try_end_2
    .catch Ljava/lang/Exception; {:try_start_2 .. :try_end_2} :catch_0

    goto :goto_2

    :catch_0
    iget-object v3, v3, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    filled-new-array {v0, v2}, [Ljava/lang/Object;

    move-result-object v0

    sget-object v2, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v3, v1, v0}, Lcom/meridian/shell/MainActivity;->t(Ljava/lang/String;[Ljava/lang/Object;)V

    :goto_2
    return-void

    :catchall_1
    move-exception v0

    iget-object v1, v3, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v1, v1, Lcom/meridian/shell/MainActivity;->h:Ljava/util/concurrent/ConcurrentHashMap;

    invoke-virtual {v1, v2}, Ljava/util/concurrent/ConcurrentHashMap;->remove(Ljava/lang/Object;)Ljava/lang/Object;

    throw v0
.end method
