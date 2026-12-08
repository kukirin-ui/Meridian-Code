# found: clean-meridian@5cc46d7 apps/chat/android/smali/com/meridian/shell/agent/AgentTools$1.smali, whole file (lines 1-332)
.class Lcom/meridian/shell/agent/AgentTools$1;
.super Ljava/lang/Object;
.source "SourceFile"


# annotations
.annotation system Ldalvik/annotation/EnclosingMethod;
    value = Lcom/meridian/shell/agent/AgentTools;->eval(Ljava/lang/String;)D
.end annotation

.annotation system Ldalvik/annotation/InnerClass;
    accessFlags = 0x1
    name = null
.end annotation


# instance fields
.field ch:I

.field pos:I

.field final synthetic val$s:Ljava/lang/String;


# direct methods
.method public constructor <init>(Ljava/lang/String;)V
    .locals 0

    iput-object p1, p0, Lcom/meridian/shell/agent/AgentTools$1;->val$s:Ljava/lang/String;

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    const/4 p1, -0x1

    iput p1, p0, Lcom/meridian/shell/agent/AgentTools$1;->pos:I

    return-void
.end method


# virtual methods
.method public eat(I)Z
    .locals 2

    :goto_0
    iget v0, p0, Lcom/meridian/shell/agent/AgentTools$1;->ch:I

    const/16 v1, 0x20

    if-ne v0, v1, :cond_0

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->next()V

    goto :goto_0

    :cond_0
    if-ne v0, p1, :cond_1

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->next()V

    const/4 p1, 0x1

    return p1

    :cond_1
    const/4 p1, 0x0

    return p1
.end method

.method public next()V
    .locals 2

    iget v0, p0, Lcom/meridian/shell/agent/AgentTools$1;->pos:I

    add-int/lit8 v0, v0, 0x1

    iput v0, p0, Lcom/meridian/shell/agent/AgentTools$1;->pos:I

    iget-object v1, p0, Lcom/meridian/shell/agent/AgentTools$1;->val$s:Ljava/lang/String;

    invoke-virtual {v1}, Ljava/lang/String;->length()I

    move-result v1

    if-ge v0, v1, :cond_0

    iget-object v0, p0, Lcom/meridian/shell/agent/AgentTools$1;->val$s:Ljava/lang/String;

    iget v1, p0, Lcom/meridian/shell/agent/AgentTools$1;->pos:I

    invoke-virtual {v0, v1}, Ljava/lang/String;->charAt(I)C

    move-result v0

    goto :goto_0

    :cond_0
    const/4 v0, -0x1

    :goto_0
    iput v0, p0, Lcom/meridian/shell/agent/AgentTools$1;->ch:I

    return-void
.end method

.method public parse()D
    .locals 4

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->next()V

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseExpr()D

    move-result-wide v0

    iget v2, p0, Lcom/meridian/shell/agent/AgentTools$1;->pos:I

    iget-object v3, p0, Lcom/meridian/shell/agent/AgentTools$1;->val$s:Ljava/lang/String;

    invoke-virtual {v3}, Ljava/lang/String;->length()I

    move-result v3

    if-lt v2, v3, :cond_0

    return-wide v0

    :cond_0
    new-instance v0, Ljava/lang/RuntimeException;

    const-string v1, "bad"

    invoke-direct {v0, v1}, Ljava/lang/RuntimeException;-><init>(Ljava/lang/String;)V

    throw v0
.end method

.method public parseExpr()D
    .locals 4

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseTerm()D

    move-result-wide v0

    :goto_0
    const/16 v2, 0x2b

    invoke-virtual {p0, v2}, Lcom/meridian/shell/agent/AgentTools$1;->eat(I)Z

    move-result v2

    if-eqz v2, :cond_0

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseTerm()D

    move-result-wide v2

    add-double/2addr v0, v2

    goto :goto_0

    :cond_0
    const/16 v2, 0x2d

    invoke-virtual {p0, v2}, Lcom/meridian/shell/agent/AgentTools$1;->eat(I)Z

    move-result v2

    if-eqz v2, :cond_1

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseTerm()D

    move-result-wide v2

    sub-double/2addr v0, v2

    goto :goto_0

    :cond_1
    return-wide v0
.end method

.method public parseFactor()D
    .locals 3

    const/16 v0, 0x2b

    invoke-virtual {p0, v0}, Lcom/meridian/shell/agent/AgentTools$1;->eat(I)Z

    move-result v0

    if-eqz v0, :cond_0

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseFactor()D

    move-result-wide v0

    return-wide v0

    :cond_0
    const/16 v0, 0x2d

    invoke-virtual {p0, v0}, Lcom/meridian/shell/agent/AgentTools$1;->eat(I)Z

    move-result v0

    if-eqz v0, :cond_1

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseFactor()D

    move-result-wide v0

    neg-double v0, v0

    return-wide v0

    :cond_1
    iget v0, p0, Lcom/meridian/shell/agent/AgentTools$1;->pos:I

    const/16 v1, 0x28

    invoke-virtual {p0, v1}, Lcom/meridian/shell/agent/AgentTools$1;->eat(I)Z

    move-result v1

    if-eqz v1, :cond_2

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseExpr()D

    move-result-wide v0

    const/16 v2, 0x29

    invoke-virtual {p0, v2}, Lcom/meridian/shell/agent/AgentTools$1;->eat(I)Z

    goto :goto_1

    :cond_2
    :goto_0
    iget v1, p0, Lcom/meridian/shell/agent/AgentTools$1;->ch:I

    const/16 v2, 0x30

    if-lt v1, v2, :cond_3

    const/16 v2, 0x39

    if-le v1, v2, :cond_4

    :cond_3
    const/16 v2, 0x2e

    if-ne v1, v2, :cond_5

    :cond_4
    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->next()V

    goto :goto_0

    :cond_5
    iget v1, p0, Lcom/meridian/shell/agent/AgentTools$1;->pos:I

    if-eq v0, v1, :cond_6

    iget-object v2, p0, Lcom/meridian/shell/agent/AgentTools$1;->val$s:Ljava/lang/String;

    invoke-virtual {v2, v0, v1}, Ljava/lang/String;->substring(II)Ljava/lang/String;

    move-result-object v0

    invoke-static {v0}, Ljava/lang/Double;->parseDouble(Ljava/lang/String;)D

    move-result-wide v0

    :goto_1
    return-wide v0

    :cond_6
    new-instance v0, Ljava/lang/RuntimeException;

    const-string v1, "num"

    invoke-direct {v0, v1}, Ljava/lang/RuntimeException;-><init>(Ljava/lang/String;)V

    throw v0
.end method

.method public parseTerm()D
    .locals 4

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseFactor()D

    move-result-wide v0

    :goto_0
    const/16 v2, 0x2a

    invoke-virtual {p0, v2}, Lcom/meridian/shell/agent/AgentTools$1;->eat(I)Z

    move-result v2

    if-eqz v2, :cond_0

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseFactor()D

    move-result-wide v2

    mul-double/2addr v0, v2

    goto :goto_0

    :cond_0
    const/16 v2, 0x2f

    invoke-virtual {p0, v2}, Lcom/meridian/shell/agent/AgentTools$1;->eat(I)Z

    move-result v2

    if-eqz v2, :cond_1

    invoke-virtual {p0}, Lcom/meridian/shell/agent/AgentTools$1;->parseFactor()D

    move-result-wide v2

    div-double/2addr v0, v2

    goto :goto_0

    :cond_1
    return-wide v0
.end method
