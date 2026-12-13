cd ~/Projets/jeux/arx-citharoedi-salus-rockstarii
N=~/.nvm/versions/node/v22.12.0/bin/node
$N _r.mjs; rm _r.mjs
bash outils/syntaxe.sh | grep -v "^ok" ; echo syntaxe-fin
git add -A && bash outils/commit.sh "Campagne stratégie-action (préparation, boutique, gelées), réglages, menu groupé, intro, 5e arène Sanctum" && git log -1 --format='%an <%ae> | %cn <%ce>'
git -c credential.helper= -c "credential.helper=!gh auth git-credential" push origin main 2>&1 | tail -2
