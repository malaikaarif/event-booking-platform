$bin = "C:\Program Files\MongoDB\Server\9.0\bin"
# ask the replica set who is primary, then take its port number
$primary = mongosh "mongodb://127.0.0.1:27101,127.0.0.1:27102,127.0.0.1:27103/?replicaSet=shard1" --quiet --eval "db.hello().primary"
$port = [int]$primary.Split(":")[1]
# stop only the process listening on that port
Stop-Process -Id (Get-NetTCPConnection -LocalPort $port -State Listen).OwningProcess -Force
Write-Host "Stopped primary on port $port. Watch the Status page."
Read-Host "Press Enter to bring it back"
Start-Process "$bin\mongod.exe" -WindowStyle Minimized -ArgumentList "--shardsvr --replSet shard1 --port $port --dbpath C:\mongo-cluster\shard1-$port\db --bind_ip 127.0.0.1 --wiredTigerCacheSizeGB 0.25 --oplogSize 128"
