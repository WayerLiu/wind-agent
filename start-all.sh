#!/usr/bin/env bash
# 一键启动：先拉起同事数字孪生服务(:8090, 需 Python3.10+)，再启动本平台(:5050)。
# 单机监控页会自动直连 8090 的真实测点；若 8090 未起，则自动回退本地移植模型。
set -e
cd "$(dirname "$0")"

# 优先用 uv 装的 python3.12，其次系统里任何 >=3.10 的解释器
UPSTREAM_PY=""
for cand in "$HOME/.local/bin/python3.12" python3.12 python3.11 python3.10 python3.13; do
  if command -v "$cand" >/dev/null 2>&1; then UPSTREAM_PY="$cand"; break; fi
done

if [ -n "$UPSTREAM_PY" ]; then
  echo "▶ 启动数字孪生上游服务 (:8090)  解释器=$UPSTREAM_PY"
  (cd 数字孪生 && WIND_TWIN_QUIET=1 "$OLDPWD/$UPSTREAM_PY" -m service.twin_api > /tmp/twin_8090.log 2>&1 &) 2>/dev/null || \
  (cd 数字孪生 && WIND_TWIN_QUIET=1 "$UPSTREAM_PY" -m service.twin_api > /tmp/twin_8090.log 2>&1 &)
  sleep 3
else
  echo "⚠ 未找到 Python3.10+，跳过上游服务；平台将使用本地移植的孪生模型。"
fi

echo "▶ 启动智慧运营平台 (:5050)"
exec python3 app.py
