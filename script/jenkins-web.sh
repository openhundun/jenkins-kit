#!/usr/bin/env bash
set -euo pipefail

readonly ARG_JOB="${1:-}"
readonly ARG_STEP="${2:-}"

readonly GIT_REPOSITORY_URL="https://github.com/openhundun/jenkins-kit"
readonly GIT_REPOSITORY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
readonly APP_NAME="jenkins-web"

function help() {
    echo "USAGE: ${0} <job__check | job__image | job__chart> [step__xxx]"
}

function job__check() {
    function step__fact() {
        cd "${GIT_REPOSITORY_DIR}"
        local chart_name="$(yq -p yaml -o yaml '.name' deploy/jenkins-web-chart/Chart.yaml)"
        local chart_version="$(yq -p yaml -o yaml '.version' deploy/jenkins-web-chart/Chart.yaml)"
        local image_repository="$(yq -p yaml -o yaml '.image.repository' deploy/jenkins-web-chart/values.yaml)"
        local image_tag="$(yq -p yaml -o yaml '.image.tag' deploy/jenkins-web-chart/values.yaml)"
        if [[ "${chart_name}" != "$(basename "${image_repository}")" || "${chart_version}" != "${image_tag}" ]]; then
            echo "[check][fact]: FAIL" >&2
            return 1
        fi
    }

    function step__install() {
        cd "${GIT_REPOSITORY_DIR}/source/${APP_NAME}"
        bun install --no-save --registry https://registry.npmmirror.com
    }

    function step__typecheck() {
        cd "${GIT_REPOSITORY_DIR}/source/${APP_NAME}"
        bun run typecheck
    }

    function step__build() {
        cd "${GIT_REPOSITORY_DIR}/source/${APP_NAME}"
        bun run build
    }

    function step__helm_lint() {
        cd "${GIT_REPOSITORY_DIR}"
        bun -e 'const fs=require("fs");const chart=JSON.parse(fs.readFileSync("deploy/jenkins-web-chart/values.schema.json","utf8"));const canonical=JSON.parse(fs.readFileSync("deploy/jenkins-web.schema.json","utf8"));delete canonical["$schema"];const sort=(v)=>Array.isArray(v)?v.map(sort):v&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map((k)=>[k,sort(v[k])])):v;if(JSON.stringify(sort(chart.properties.config))!==JSON.stringify(sort(canonical))){console.error("[check][helm_lint]: chart 内置 config schema 与 deploy/jenkins-web.schema.json 不一致");process.exit(1);}'
        helm lint deploy/jenkins-web-chart
        helm template "${APP_NAME}" deploy/jenkins-web-chart > /dev/null
    }

    function all() {
        step__fact
        step__install
        step__typecheck
        step__build
        step__helm_lint
    }

    case "${ARG_STEP}" in
    step__fact) step__fact ;;
    step__install) step__install ;;
    step__typecheck) step__typecheck ;;
    step__build) step__build ;;
    step__helm_lint) step__helm_lint ;;
    *) all ;;
    esac
}

function job__image() {
    readonly IMAGE_REGISTRY="${IMAGE_REGISTRY:-ghcr.io}"
    readonly IMAGE_REPOSITORY_OWNER="${IMAGE_REPOSITORY_OWNER:-openhundun}"

    function step__build() {
        cd "${GIT_REPOSITORY_DIR}"
        local chart_version="$(yq -p yaml -o yaml '.version' deploy/jenkins-web-chart/Chart.yaml)"
        local image_repository="$(yq -p yaml -o yaml '.image.repository' deploy/jenkins-web-chart/values.yaml)"
        docker buildx create --name openhundun --driver docker-container --use > /dev/null 2>&1 || docker buildx use openhundun
        docker buildx build --file deploy/jenkins-web-image/Dockerfile --tag "${IMAGE_REGISTRY}/${IMAGE_REPOSITORY_OWNER}/$(basename "${image_repository}"):${chart_version}" --platform linux/amd64,linux/arm64 --provenance false --sbom false --annotation "index:org.opencontainers.image.source=${GIT_REPOSITORY_URL}" --push "${GIT_REPOSITORY_DIR}"
    }

    function all() {
        step__build
    }

    case "${ARG_STEP}" in
    step__build) step__build ;;
    *) all ;;
    esac
}

function job__chart() {
    readonly CHART_REGISTRY="${CHART_REGISTRY:-ghcr.io}"
    readonly CHART_REPOSITORY_OWNER="${CHART_REPOSITORY_OWNER:-openhundun}"
    readonly TMP_DIR="${GIT_REPOSITORY_DIR}/out/chart"

    function step__package() {
        cd "${GIT_REPOSITORY_DIR}"
        rm -rf "${TMP_DIR}"
        mkdir -p "${TMP_DIR}"
        helm package deploy/jenkins-web-chart --destination "${TMP_DIR}"
    }

    function step__push() {
        cd "${GIT_REPOSITORY_DIR}"
        local chart_name="$(yq -p yaml -o yaml '.name' deploy/jenkins-web-chart/Chart.yaml)"
        local chart_version="$(yq -p yaml -o yaml '.version' deploy/jenkins-web-chart/Chart.yaml)"
        helm push "${TMP_DIR}/${chart_name}-${chart_version}.tgz" "oci://${CHART_REGISTRY}/${CHART_REPOSITORY_OWNER}/charts"
    }

    function all() {
        step__package
        step__push
    }

    case "${ARG_STEP}" in
    step__package) step__package ;;
    step__push) step__push ;;
    *) all ;;
    esac
}

case "${ARG_JOB}" in
job__check) job__check ;;
job__image) job__image ;;
job__chart) job__chart ;;
*) help ;;
esac
