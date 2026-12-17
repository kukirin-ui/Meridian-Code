# Link: large mirror snapshot cache

The Data.mirrorSection("pack") bridge must never copy the large pack while holding Data.class, because mirrorIndex() also needs that monitor on the WebView bridge thread. Snapshot extraction runs on the dedicated daemon MIRROR_SECTION executor.

VersionedSnapshot owns only version/cache/loading state. Data separately protects mapped shared-memory lifetime with MIRROR_MEMORY: a worker holds that lock while reading the mapped buffer, and a remap waits for the read to finish before closing the old SharedMemory. The worker does not hold Data.class during MirrorLayout.section(...).

A version change resets cache state. Completion/failure from an older worker must not publish into, or clear the loading flag of, a newer version. A successful snapshot is delivered once; empty/failing attempts may be retried. A remap invalidates all versions.

JVM regression coverage: VersionedSnapshotTest covers one-shot delivery, version invalidation, stale completion, retry after empty/failure, remap invalidation and a concurrent stale-worker race. This does not replace Android SharedMemory/device tests.
