# opens the backend and the website, each in its own window
Start-Process powershell -WorkingDirectory "$PSScriptRoot\server" -ArgumentList "-NoExit","-Command","npm start"
Start-Process powershell -WorkingDirectory "$PSScriptRoot" -ArgumentList "-NoExit","-Command","npm run dev"
