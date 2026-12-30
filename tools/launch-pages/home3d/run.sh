cd "$LAUNCH_DIR/home3d"
python3 -c "
import json,os
for k,s,b in json.load(open('jobs.json')):
    f=f'png/{k}-{b[0]}.png'
    if not os.path.exists(f): print(f'{k}:{b[0] or \"\"}:{f}')" | xargs -P 1 -n 4 nice -n 10 env T=4 ../bl/bin/python render.py >> render.log 2>&1
