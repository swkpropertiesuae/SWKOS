cd "$LAUNCH_DIR"; SKIP=1 nice -n 8 xargs -P 3 -n 4 python3 gen/film.py < gen/slugs.txt
