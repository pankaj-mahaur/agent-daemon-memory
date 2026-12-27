# Panel sets by service type

Read when: choosing the service-specific panels and the usual failure to ask about.

Pick the closest set and drop what answers no question. Each line is a starting list, not a required one.

## Web front door or API proxy

Requests per second; failures by status class; response time percentiles; backends up; open connections.
Usual failure: one backend down or slow while the average looks fine.

## Queue and background workers

Queue depth; age of the oldest item; processing rate; failures and retries; dead-letter count; worker count.
Usual failure: depth looks small but the oldest item never moves.

## Log-style broker

Live nodes; partitions short of replicas; produce and consume volume; how far consumers trail; disk and network headroom.
Usual failure: a consumer falls behind until retention deletes unread data.

## Search cluster or database

Replica state; unplaced shards or replication delay; query time; ingest speed; heap and collector pauses; free disk; connection pool use.
Usual failure: disk or pool fills and writes start failing.

## Scheduled jobs and automations

Last successful run; run age against the expected interval; duration; failures. Show "configured" apart from "recently succeeded".
Usual failure: the job silently stops being started.

## GPU or serverless inference endpoint

Queued requests and wait time; running and idle workers; cold start time; execution time percentiles; failure ratio; spend per day.
Usual failure: cold starts or a queue hide behind a good execution time, or idle workers run up cost.
