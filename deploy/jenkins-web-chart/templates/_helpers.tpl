{{- define "jenkins-web.selectorLabels" -}}
app.kubernetes.io/name: {{ .Chart.Name }}
app.kubernetes.io/instance: {{ .Release.Name }}
{{- end }}

{{- define "jenkins-web.labels" -}}
helm.sh/chart: {{ printf "%s-%s" .Chart.Name .Chart.Version | replace "+" "_" }}
app.kubernetes.io/managed-by: {{ .Release.Service }}
app.kubernetes.io/version: {{ .Values.image.tag | quote }}
{{ include "jenkins-web.selectorLabels" . }}
{{- end }}

{{- define "jenkins-web.fullname" -}}
{{- if contains .Chart.Name .Release.Name -}}
{{- .Release.Name -}}
{{- else -}}
{{- printf "%s-%s" .Release.Name .Chart.Name -}}
{{- end -}}
{{- end -}}

{{- define "jenkins-web.envoyFullname" -}}
{{- printf "%s-envoy" (include "jenkins-web.fullname" .) -}}
{{- end -}}

{{- define "jenkins-web.image" -}}
{{- printf "%s/%s:%s" .Values.image.registry .Values.image.repository .Values.image.tag -}}
{{- end -}}

{{- define "jenkins-web.envoyImage" -}}
{{- printf "%s/%s:%s" .Values.envoy.image.registry .Values.envoy.image.repository .Values.envoy.image.tag -}}
{{- end -}}

{{- define "jenkins-web.config" -}}
{{- $config := deepCopy (.Values.config | default dict) -}}
{{- $proxyUrl := "" -}}
{{- if kindIs "string" $config.proxyUrl -}}
{{- $proxyUrl = trim $config.proxyUrl -}}
{{- end -}}
{{- if eq $proxyUrl "" -}}
{{- if .Values.envoy.enabled -}}
{{- $proxyUrl = "/jenkins/" -}}
{{- end -}}
{{- else -}}
{{- $proxyUrl = $config.proxyUrl -}}
{{- end -}}
{{- $_ := set $config "proxyUrl" $proxyUrl -}}
{{- toJson $config -}}
{{- end -}}
