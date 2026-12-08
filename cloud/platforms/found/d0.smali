# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/d0.smali, whole file (lines 1-231)
.class public abstract Lcom/meridian/shell/d0;
.super Ljava/lang/Object;
.source "SourceFile"


# static fields
.field public static final a:[Lcom/meridian/shell/c0;

.field public static final b:Ljava/util/List;


# direct methods
.method static constructor <clinit>()V
    .locals 11

    new-instance v0, Lcom/meridian/shell/c0;

    const-string v1, "https://api.groq.com/openai/v1"

    const-string v2, "openai/gpt-oss-120b"

    const-string v3, "groq"

    invoke-direct {v0, v3, v1, v2}, Lcom/meridian/shell/c0;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V

    new-instance v1, Lcom/meridian/shell/c0;

    const-string v2, "https://openrouter.ai/api/v1"

    const-string v3, "openai/gpt-oss-120b:free"

    const-string v4, "openrouter"

    invoke-direct {v1, v4, v2, v3}, Lcom/meridian/shell/c0;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V

    new-instance v2, Lcom/meridian/shell/c0;

    const-string v3, "https://api.mistral.ai/v1"

    const-string v4, "mistral-small-2603"

    const-string v5, "mistral"

    invoke-direct {v2, v5, v3, v4}, Lcom/meridian/shell/c0;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V

    new-instance v3, Lcom/meridian/shell/c0;

    const-string v4, "https://api.cerebras.ai/v1"

    const-string v5, "gpt-oss-120b"

    const-string v6, "cerebras"

    invoke-direct {v3, v6, v4, v5}, Lcom/meridian/shell/c0;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V

    new-instance v4, Lcom/meridian/shell/c0;

    const-string v5, "https://integrate.api.nvidia.com/v1"

    const-string v6, "nvidia/nemotron-3-super-120b-a12b"

    const-string v7, "nvidia"

    invoke-direct {v4, v7, v5, v6}, Lcom/meridian/shell/c0;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V

    new-instance v5, Lcom/meridian/shell/c0;

    const-string v6, "https://api.openai.com/v1"

    const-string v7, "gpt-6-luna"

    const-string v8, "openai"

    invoke-direct {v5, v8, v6, v7}, Lcom/meridian/shell/c0;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V

    new-instance v6, Lcom/meridian/shell/c0;

    const-string v7, "https://api.x.ai/v1"

    const-string v8, "grok-4.3"

    const-string v9, "xai"

    invoke-direct {v6, v9, v7, v8}, Lcom/meridian/shell/c0;-><init>(Ljava/lang/String;Ljava/lang/String;Ljava/lang/String;)V

    filled-new-array/range {v0 .. v6}, [Lcom/meridian/shell/c0;

    move-result-object v0

    sput-object v0, Lcom/meridian/shell/d0;->a:[Lcom/meridian/shell/c0;

    const-string v0, "meta-llama/llama-4-scout-17b-16e-instruct"

    const-string v1, "qwen/qwen3-32b"

    const-string v2, "llama-3.3-70b-versatile"

    const-string v3, "llama-3.1-8b-instant"

    filled-new-array {v2, v3, v0, v1}, [Ljava/lang/String;

    move-result-object v0

    invoke-static {v0}, Ljava/util/Arrays;->asList([Ljava/lang/Object;)Ljava/util/List;

    move-result-object v0

    sput-object v0, Lcom/meridian/shell/d0;->b:Ljava/util/List;

    return-void
.end method

.method public static a(Ljava/lang/String;)Lcom/meridian/shell/c0;
    .locals 4

    sget-object v0, Lcom/meridian/shell/d0;->a:[Lcom/meridian/shell/c0;

    const/4 v1, 0x0

    :goto_0
    const/4 v2, 0x7

    if-ge v1, v2, :cond_1

    aget-object v2, v0, v1

    iget-object v3, v2, Lcom/meridian/shell/c0;->a:Ljava/lang/String;

    invoke-virtual {v3, p0}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v3

    if-eqz v3, :cond_0

    return-object v2

    :cond_0
    add-int/lit8 v1, v1, 0x1

    goto :goto_0

    :cond_1
    const/4 p0, 0x0

    return-object p0
.end method

.method public static b(Ljava/lang/String;)Z
    .locals 1

    const-string v0, "custom"

    invoke-virtual {v0, p0}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result v0

    if-nez v0, :cond_1

    invoke-static {p0}, Lcom/meridian/shell/d0;->a(Ljava/lang/String;)Lcom/meridian/shell/c0;

    move-result-object p0

    if-eqz p0, :cond_0

    goto :goto_0

    :cond_0
    const/4 p0, 0x0

    goto :goto_1

    :cond_1
    :goto_0
    const/4 p0, 0x1

    :goto_1
    return p0
.end method

.method public static c(Ljava/lang/String;Ljava/lang/String;)Ljava/lang/String;
    .locals 2

    invoke-static {p0}, Lcom/meridian/shell/d0;->a(Ljava/lang/String;)Lcom/meridian/shell/c0;

    move-result-object v0

    if-nez p1, :cond_0

    const-string p1, ""

    goto :goto_0

    :cond_0
    invoke-virtual {p1}, Ljava/lang/String;->trim()Ljava/lang/String;

    move-result-object p1

    :goto_0
    invoke-virtual {p1}, Ljava/lang/String;->isEmpty()Z

    move-result v1

    if-eqz v1, :cond_1

    if-eqz v0, :cond_1

    iget-object p1, v0, Lcom/meridian/shell/c0;->c:Ljava/lang/String;

    :cond_1
    const-string v1, "groq"

    invoke-virtual {v1, p0}, Ljava/lang/String;->equals(Ljava/lang/Object;)Z

    move-result p0

    if-eqz p0, :cond_2

    sget-object p0, Lcom/meridian/shell/d0;->b:Ljava/util/List;

    invoke-interface {p0, p1}, Ljava/util/List;->contains(Ljava/lang/Object;)Z

    move-result p0

    if-eqz p0, :cond_2

    iget-object p1, v0, Lcom/meridian/shell/c0;->c:Ljava/lang/String;

    :cond_2
    return-object p1
.end method
