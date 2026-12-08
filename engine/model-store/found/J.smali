# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/J.smali, whole file (lines 1-168)
.class public final Lcom/meridian/shell/J;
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

    iput-object p1, p0, Lcom/meridian/shell/J;->c:Lcom/meridian/shell/MainActivity$Deck;

    iput-boolean p2, p0, Lcom/meridian/shell/J;->a:Z

    iput-object p3, p0, Lcom/meridian/shell/J;->b:Ljava/lang/String;

    return-void
.end method


# virtual methods
.method public final run()V
    .locals 8

    iget-object v0, p0, Lcom/meridian/shell/J;->c:Lcom/meridian/shell/MainActivity$Deck;

    iget-boolean v1, p0, Lcom/meridian/shell/J;->a:Z

    invoke-static {v0, v1}, Lcom/meridian/shell/MainActivity$Deck;->c(Lcom/meridian/shell/MainActivity$Deck;Z)Z

    move-result v1

    const-string v2, "message"

    const-string v3, "ok"

    const-string v4, "hf-search"

    if-eqz v1, :cond_0

    iget-object v0, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v1, Ljava/lang/Boolean;->FALSE:Ljava/lang/Boolean;

    const-string v5, "VPN-only is on and no VPN is active; nothing was sent."

    filled-new-array {v3, v1, v2, v5}, [Ljava/lang/Object;

    move-result-object v1

    sget-object v2, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0, v4, v1}, Lcom/meridian/shell/MainActivity;->t(Ljava/lang/String;[Ljava/lang/Object;)V

    return-void

    :cond_0
    :try_start_0
    new-instance v1, Lorg/json/JSONArray;

    invoke-direct {v1}, Lorg/json/JSONArray;-><init>()V

    iget-object v5, p0, Lcom/meridian/shell/J;->b:Ljava/lang/String;

    iget-object v6, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    iget-object v6, v6, Lcom/meridian/shell/MainActivity;->c:Lcom/meridian/shell/SecretStore;

    invoke-virtual {v6}, Lcom/meridian/shell/SecretStore;->getHfToken()Ljava/lang/String;

    move-result-object v6

    invoke-static {v5, v6}, La/g;->n(Ljava/lang/String;Ljava/lang/String;)Ljava/util/ArrayList;

    move-result-object v5

    invoke-virtual {v5}, Ljava/util/ArrayList;->iterator()Ljava/util/Iterator;

    move-result-object v5

    :goto_0
    invoke-interface {v5}, Ljava/util/Iterator;->hasNext()Z

    move-result v6

    if-eqz v6, :cond_1

    invoke-interface {v5}, Ljava/util/Iterator;->next()Ljava/lang/Object;

    move-result-object v6

    check-cast v6, La/f;

    invoke-virtual {v6}, La/f;->a()Lorg/json/JSONObject;

    move-result-object v6

    invoke-virtual {v1, v6}, Lorg/json/JSONArray;->put(Ljava/lang/Object;)Lorg/json/JSONArray;

    goto :goto_0

    :catch_0
    move-exception v1

    goto :goto_1

    :cond_1
    iget-object v5, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v6, Ljava/lang/Boolean;->TRUE:Ljava/lang/Boolean;

    const-string v7, "repos"

    filled-new-array {v3, v6, v7, v1}, [Ljava/lang/Object;

    move-result-object v1

    invoke-virtual {v5, v4, v1}, Lcom/meridian/shell/MainActivity;->t(Ljava/lang/String;[Ljava/lang/Object;)V
    :try_end_0
    .catch Ljava/lang/Exception; {:try_start_0 .. :try_end_0} :catch_0

    goto :goto_2

    :goto_1
    iget-object v0, v0, Lcom/meridian/shell/MainActivity$Deck;->this$0:Lcom/meridian/shell/MainActivity;

    sget-object v5, Ljava/lang/Boolean;->FALSE:Ljava/lang/Boolean;

    new-instance v6, Ljava/lang/StringBuilder;

    const-string v7, "Hugging Face search failed: "

    invoke-direct {v6, v7}, Ljava/lang/StringBuilder;-><init>(Ljava/lang/String;)V

    invoke-virtual {v1}, Ljava/lang/Throwable;->getMessage()Ljava/lang/String;

    move-result-object v1

    invoke-virtual {v6, v1}, Ljava/lang/StringBuilder;->append(Ljava/lang/String;)Ljava/lang/StringBuilder;

    invoke-virtual {v6}, Ljava/lang/StringBuilder;->toString()Ljava/lang/String;

    move-result-object v1

    filled-new-array {v3, v5, v2, v1}, [Ljava/lang/Object;

    move-result-object v1

    sget-object v2, Lcom/meridian/shell/MainActivity;->C:Ljava/lang/Object;

    invoke-virtual {v0, v4, v1}, Lcom/meridian/shell/MainActivity;->t(Ljava/lang/String;[Ljava/lang/Object;)V

    :goto_2
    return-void
.end method
