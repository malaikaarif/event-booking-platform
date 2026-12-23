# Demo script (run from the evento folder)

## Before Ma'am comes (close extra apps)
powershell -ExecutionPolicy Bypass -File db\start-cluster.ps1
cd server; npm run seed; cd ..
powershell -ExecutionPolicy Bypass -File start-app.ps1

## 1. Cluster (Compass shell on 27400)
sh.status()

## 2. Website
Log in: customer@evento.test / customer123
Search "Hackathon", book a seat, show My Bookings

## 3. Concurrency
cd server; npm run test:concurrency; cd ..

## 4. Query optimization
cd server; node --env-file=.env scripts/explain.js; cd ..

## 5. Replication (log in as admin@evento.test / admin12345, open Status)
powershell -ExecutionPolicy Bypass -File db\failover-demo.ps1

## 6. Sharding
mongosh "mongodb://127.0.0.1:27400/evento" --eval "db.bookings.getShardDistribution()"
mongosh --port 27400 --file db\sharding-demo.js

## 7. Analytics and security (Iqra, backend must be running)
cd server; npm run test:analytics
npm run demo:security
npm run demo:speed
npm run demo:access; cd ..
# demo:security needs DEMO_ROUTES=on in server\.env
Admin Dashboard page: click Refresh summary
cd server; npm run demo:security; npm run demo:access; npm run demo:speed; cd ..
