# found: clean-meridian@5cc46d7 apps/chat/android/smali/a/c.smali, whole file (lines 1-65)
.class public final synthetic La/c;
.super Ljava/lang/Object;
.source "SourceFile"

# interfaces
.implements Ljava/util/Comparator;


# instance fields
.field public final synthetic a:I


# direct methods
.method public synthetic constructor <init>(I)V
    .locals 0

    iput p1, p0, La/c;->a:I

    invoke-direct {p0}, Ljava/lang/Object;-><init>()V

    return-void
.end method


# virtual methods
.method public final compare(Ljava/lang/Object;Ljava/lang/Object;)I
    .locals 2

    iget v0, p0, La/c;->a:I

    check-cast p1, La/e;

    check-cast p2, La/e;

    packed-switch v0, :pswitch_data_0

    iget-object p1, p1, La/e;->b:Ljava/lang/String;

    iget-object p2, p2, La/e;->b:Ljava/lang/String;

    invoke-virtual {p1, p2}, Ljava/lang/String;->compareTo(Ljava/lang/String;)I

    move-result p1

    return p1

    :pswitch_0
    iget-wide v0, p1, La/e;->e:J

    iget-wide p1, p2, La/e;->e:J

    invoke-static {v0, v1, p1, p2}, Ljava/lang/Long;->compare(JJ)I

    move-result p1

    return p1

    nop

    :pswitch_data_0
    .packed-switch 0x0
        :pswitch_0
    .end packed-switch
.end method
