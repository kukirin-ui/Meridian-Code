# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/K.smali, whole file (lines 1-234)
.class public final Lcom/meridian/shell/K;
.super Ljava/lang/Object;
.source "SourceFile"

# interfaces
.implements Ljava/lang/Runnable;


# instance fields
.field public final synthetic a:Z

.field public final synthetic b:Ljava/lang/String;

.field public final synthetic c:Lcom/meridian/shell/MainActivity$Deck;


# direct methods
.method public constructor <init>(Lcom/meridian/shell/MainActivity$Deck;ZLjava/lang/String;)V
    .locals 0

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    iput-object p1, p0, Lcom/meridian/shell/K;->c:Lcom/meridian/shell/MainActivity$Deck;

    iput-boolean p2, p0, Lcom/meridian/shell/K;->a:Z

    iput-object p3, p0, Lcom/meridian/shell/K;->b:Ljava/lang/String;

    return-void
.end method


# virtual methods
.method public final run()V
    .locals 13

    iget-object v0, p0, Lcom/meridian/shell/K;->c:Lcom/meridian/shell/MainActivity$Deck;

    iget-boolean v1, p0, Lcom/meridian/shell/K;->a:Z

    invoke-static {v0, v1}, Lcom/meridian/shell/MainActivity$Deck;->c(Lcom/meridian/shell/MainActivity$Deck;Z)Z

    move-result v1

    const-string v2, "hf-files"

    if-eqz v1, :cond_0

    iget-object v0, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v6, Ljava/lang/Boolean;->FALSE:Ljava/lang/Boolean;

    iget-object v4, p0, Lcom/meridian/shell/K;->b:Ljava/lang/String;

    const-string v5, "ok"

    const-string v3, "repo"

    const-string v7, "message"

    const-string v8, "VPN-only is on and no VPN is active."

    filled-new-array/range {v3 .. v8}, [Ljava/lang/Object;

    move-result-object v1

    sget-object v3, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0, v2, v1}, Lcom/meridian/shell/MainActivity;->t(Ljava/lang/String;[Ljava/lang/Object;)V

    return-void

    :cond_0
    :try_start_0
    iget-object v1, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v1, v1, Lcom/meridian/shell/MainActivity;->f:La/b;

    const-wide/16 v3, 0x0

    if-eqz v1, :cond_1

    iget-wide v5, v1, La/b;->a:J

    goto :goto_0

    :catch_0
    move-exception v1

    goto :goto_3

    :cond_1
    move-wide v5, v3

    :goto_0
    new-instance v12, Lorg/json/JSONArray;

    invoke-direct {v12}, Lorg/json/JSONArray;-><init>()V

    iget-object v1, p0, Lcom/meridian/shell/K;->b:Ljava/lang/String;

    iget-object v7, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v7, v7, Lcom/meridian/shell/MainActivity;->c:Lcom/meridian/shell/SecretStore;

    invoke-virtual {v7}, Lcom/meridian/shell/SecretStore;->getHfToken()Ljava/lang/String;

    move-result-object v7

    invoke-static {v1, v7, v5, v6}, La/g;->f(Ljava/lang/String;Ljava/lang/String;J)Ljava/util/ArrayList;

    move-result-object v1

    invoke-virtual {v1}, Ljava/util/ArrayList;->iterator()Ljava/util/Iterator;

    move-result-object v1

    :goto_1
    invoke-interface {v1}, Ljava/util/Iterator;->hasNext()Z

    move-result v5

    if-eqz v5, :cond_3

    invoke-interface {v1}, Ljava/util/Iterator;->next()Ljava/lang/Object;

    move-result-object v5

    check-cast v5, La/e;

    invoke-virtual {v5}, La/e;->c()Lorg/json/JSONObject;

    move-result-object v6

    invoke-static {v0}, Lcom/meridian/shell/MainActivity$Deck;->a(Lcom/meridian/shell/MainActivity$Deck;)Ljava/io/File;

    move-result-object v7

    invoke-static {v7, v5}, La/g;->b(Ljava/io/File;La/e;)Z

    move-result v7

    const-string v8, "downloaded"

    invoke-virtual {v6, v8, v7}, Lorg/json/JSONObject;->put(Ljava/lang/String;Z)Lorg/json/JSONObject;

    const-string v8, "partialBytes"

    if-eqz v7, :cond_2

    move-wide v9, v3

    goto :goto_2

    :cond_2
    invoke-static {v0}, Lcom/meridian/shell/MainActivity$Deck;->a(Lcom/meridian/shell/MainActivity$Deck;)Ljava/io/File;

    move-result-object v7

    invoke-static {v7, v5}, La/g;->k(Ljava/io/File;La/e;)J

    move-result-wide v9

    :goto_2
    invoke-virtual {v6, v8, v9, v10}, Lorg/json/JSONObject;->put(Ljava/lang/String;J)Lorg/json/JSONObject;

    invoke-virtual {v12, v6}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    goto :goto_1

    :cond_3
    iget-object v1, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    const-string v7, "repo"

    iget-object v8, p0, Lcom/meridian/shell/K;->b:Ljava/lang/String;

    const-string v9, "ok"

    sget-object v10, Ljava/lang/Boolean;->TRUE:Ljava/lang/Boolean;

    const-string v11, "files"

    filled-new-array/range {v7 .. v12}, [Ljava/lang/Object;

    move-result-object v3

    invoke-virtual {v1, v2, v3}, Lcom/meridian/shell/MainActivity;->t(Ljava/lang/String;[Ljava/lang/Object;)V
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    goto :goto_4

    :goto_3
    iget-object v0, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v6, Ljava/lang/Boolean;->FALSE:Ljava/lang/Boolean;

    new-instance v3, Ljava/lang/StringBuilder;

    const-string v4, "Could not list files: "

    invoke-direct {v3, v4}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {v1}, Ljava/lang/Throwable;->getMessage()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {v3, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v3}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v8

    const-string v5, "ok"

    const-string v7, "message"

    const-string v3, "repo"

    iget-object v4, p0, Lcom/meridian/shell/K;->b:Ljava/lang/String;

    filled-new-array/range {v3 .. v8}, [Ljava/lang/Object;

    move-result-object v1

    sget-object v3, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0, v2, v1}, Lcom/meridian/shell/MainActivity;->t(Ljava/lang/String;[Ljava/lang/Object;)V

    :goto_4
    return-void
.end method
