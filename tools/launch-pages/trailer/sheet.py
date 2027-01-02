import sys,json; from look import *
D=projects(); a,b=int(sys.argv[1]),int(sys.argv[2]); n=int(sys.argv[3]) if len(sys.argv)>3 else 8; w,h=(300,375); o=[]
for i in range(a,min(b,len(D))):
    f=R+f"hw/out/{D[i]['slug']}/poster.jpg"; m=cv2.resize(cv2.imread(f),(w,h),interpolation=cv2.INTER_AREA) if os.path.exists(f) else np.zeros((h,w,3),np.uint8); cv2.putText(m,str(i),(4,h-4),0,.5,(0,0,255),1,cv2.LINE_AA); o.append(m)
while len(o)%n: o.append(np.zeros((h,w,3),np.uint8))
cv2.imwrite(R+f'hw/t/post-{a}.jpg',np.vstack([np.hstack(o[i:i+n]) for i in range(0,len(o),n)]),[1,88])
