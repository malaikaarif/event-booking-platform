$bin = "C:\Program Files\MongoDB\Server\9.0\bin"
$root = "C:\mongo-cluster"
$small = "--bind_ip 127.0.0.1 --wiredTigerCacheSizeGB 0.25 --oplogSize 128"
# config server first, then the shards
Start-Process "$bin\mongod.exe" -WindowStyle Minimized -ArgumentList "--configsvr --replSet cfg --port 27301 --dbpath $root\cfg\db $small"
foreach ($p in 27101,27102,27103) {
  Start-Process "$bin\mongod.exe" -WindowStyle Minimized -ArgumentList "--shardsvr --replSet shard1 --port $p --dbpath $root\shard1-$p\db $small"
}
Start-Process "$bin\mongod.exe" -WindowStyle Minimized -ArgumentList "--shardsvr --replSet shard2 --port 27201 --dbpath $root\shard2\db $small"
Start-Sleep 10
# router last
Start-Process "$bin\mongos.exe" -WindowStyle Minimized -ArgumentList "--configdb cfg/127.0.0.1:27301 --port 27400 --bind_ip 127.0.0.1"
