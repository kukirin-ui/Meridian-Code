# Meridian NullCloud

## What NullCloud does
NullCloud reads any page or file the way you need it: it fetches a web page (or opens a file), takes out what matters and
gives it back plainly. Its pages are Home, Read, Tools, Library and Settings. Your reads land in the Library.
<!-- covers: pages -->

## Reading with and without a model
A read is a chain job: Core gives it the first free model server (8080, 8081, 8082, then NullCloud's own 8083). With no model
free NullCloud still reads: it extracts the text itself and sends its question-and-answer card to Core, which checks it before
the family trusts it.

## When a page reads wrong
Tools shows the phone NullCloud detected; if it is wrong, "Not right? Enter your phone" lets you type the phone's name and
save it. "Or choose a file" reads a file instead of a page; Advanced has the rest. If a
page needs the internet and there is none, NullCloud says so; check Wi-Fi or mobile data, this app's
own switch in Settings › Internet, and hard offline in Core › System › Network.
