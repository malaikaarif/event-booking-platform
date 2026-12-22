# router first, config server last
foreach ($p in 27400,27201,27103,27102,27101,27301) {
  mongosh --port $p --quiet --eval "db.adminCommand({shutdown:1, force:true})"
}
