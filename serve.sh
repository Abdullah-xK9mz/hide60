#!/bin/bash
# تشغيل اللعبة محليًا — افتح http://localhost:8080 بعد كده
cd "$(dirname "$0")"
echo "افتح: http://localhost:8080"
python3 -m http.server 8080
