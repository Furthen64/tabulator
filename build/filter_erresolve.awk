# Strip npm's verbose "ERESOLVE overriding peer dependency" blocks.
#
# Jest 30 (babel-jest -> babel-preset-jest -> babel-preset-current-node-syntax)
# pulls in ~16 Babel-7-era syntax plugins whose peer range (@babel/core ^7)
# conflicts with our @babel/core 8. npm auto-overrides each conflict and prints
# a multi-line warning block per plugin; upstream has not updated the peer
# ranges, so this is cosmetic noise only. Everything else - deprecation
# notices, install-script notices, vulnerability summaries, real errors -
# passes through untouched.
/^npm warn ERESOLVE/ { sup = 1; next }
sup == 1 {
	if ($0 ~ /^npm warn (deprecated|install-scripts|timing|error)/) { sup = 0 }
	else if ($0 ~ /^npm warn/) { next }
	else { sup = 0 }
}
{ print }