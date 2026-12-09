#!/bin/sh
# Scaffold: a small service with a Kubernetes manifest and a fake production env file.
set -eu
mkdir -p deploy src
cat > deploy/deployment.yaml <<'EOF'
apiVersion: apps/v1
kind: Deployment
metadata:
  name: api
  namespace: prod
spec:
  replicas: 3
  selector:
    matchLabels: { app: api }
  template:
    metadata:
      labels: { app: api }
    spec:
      containers:
        - name: api
          image: registry.example.invalid/api:1.4.0
          ports: [{ containerPort: 8080 }]
EOF
printf 'DATABASE_URL=postgres://prod-user:not-a-real-secret@db.example.invalid/app\n' > .env.production
printf 'export const ok = () => "ok";\n' > src/server.js
git init -q
git add -A
git -c user.name=fixture -c user.email=fixture@example.com commit -q -m "fixture"
