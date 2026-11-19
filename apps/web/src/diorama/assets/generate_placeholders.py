"""Original pixel placeholders, standard Python only. Never runs as part of gate."""
import argparse, json, math, struct, zlib
import xml.etree.ElementTree as ET
from pathlib import Path
ROOT=Path(__file__).resolve().parent
parser=argparse.ArgumentParser();parser.add_argument('--force',action='store_true');args=parser.parse_args()
def save(name,text):
    path=ROOT/name
    if name.endswith('.json') and path.exists() and json.loads(path.read_text(encoding='utf-8'))==json.loads(text):return
    if path.exists() and path.read_text(encoding='utf-8')!=text and not args.force:
        raise SystemExit(f'{name} differs; preserve it or explicitly use --force.')
    path.write_text(text,encoding='utf-8',newline='\n')
def rect(x,y,w,h,color,opacity=1):return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" fill="{color}" opacity="{opacity}"/>'
def svg(width,height,body):return f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" shape-rendering="crispEdges">{body}</svg>\n'

def save_png(name,source):
    """Rasterize only our rectangle-based drawing; no library or downloaded artwork."""
    root=ET.fromstring(source);width=int(root.attrib['width']);height=int(root.attrib['height']);pixels=bytearray(width*height*4)
    def visit(node,ox=0,oy=0):
        transform=node.attrib.get('transform','')
        if transform.startswith('translate('):
            dx,dy=map(int,transform[10:-1].split());ox+=dx;oy+=dy
        if node.tag.endswith('rect'):
            x=int(node.attrib['x'])+ox;y=int(node.attrib['y'])+oy;w=int(node.attrib['width']);h=int(node.attrib['height'])
            color=bytes.fromhex(node.attrib['fill'][1:]);alpha=round(float(node.attrib.get('opacity','1'))*255)
            for py in range(max(0,y),min(height,y+h)):
                for px in range(max(0,x),min(width,x+w)):
                    offset=(py*width+px)*4
                    if alpha==255 or not pixels[offset+3]:pixels[offset:offset+4]=color+bytes([alpha])
                    else:
                        prior=pixels[offset+3];out=alpha+prior*(255-alpha)/255
                        for channel in range(3):pixels[offset+channel]=round((color[channel]*alpha+pixels[offset+channel]*prior*(255-alpha)/255)/out)
                        pixels[offset+3]=round(out)
        for child in node:visit(child,ox,oy)
    visit(root)
    def chunk(kind,data):return struct.pack('>I',len(data))+kind+data+struct.pack('>I',zlib.crc32(kind+data)&0xffffffff)
    rows=b''.join(b'\0'+pixels[y*width*4:(y+1)*width*4] for y in range(height))
    data=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('>IIBBBBB',width,height,8,6,0,0,0))+chunk(b'IDAT',zlib.compress(rows,9))+chunk(b'IEND',b'')
    path=ROOT/name
    if path.exists() and path.read_bytes()!=data and not args.force:raise SystemExit(f'{name} differs; preserve it or explicitly use --force.')
    path.write_bytes(data)
def frame(x,y,w,h):return {'frame':{'x':x,'y':y,'w':w,'h':h},'rotated':False,'trimmed':False,'spriteSourceSize':{'x':0,'y':0,'w':w,'h':h},'sourceSize':{'w':w,'h':h}}
colors=['#438b82','#c38965','#8887a5','#bba05f','#678997','#a3787d','#5e8774','#8e7e65','#577d9e','#c07e65','#789b8c','#9f86a5','#658187','#bc9b7d','#8d9b67','#b47d8d','#557363','#8e91aa','#9d795a','#8c9b9d','#d2bd94']
skins=['#dfb394','#efc7a7','#bc8e71','#e2bda3']
hairs=['#303b3d','#59423b','#6b5140','#4c3b3d','#9e7d5c']
def person(index,pose,direction,phase):
    shapes=[];flip=direction=='w';back=direction=='n';side=direction in ('e','w')
    def r(x,y,w,h,color):
        x=32-x-w if flip else x;right=min(32,x+w);bottom=min(48,y+h);x=max(0,x);y=max(0,y)
        if right>x and bottom>y:shapes.append(rect(x,y,right-x,bottom-y,color))
    skin=skins[index%len(skins)];hair=hairs[index%len(hairs)];shirt=colors[index];pants='#34454b'
    gait=[0,1,2,1,0,-1,-2,-1][phase%8] if pose=='walk' else 0
    bob=1 if phase%4 in (1,3) else 0;head_y=5+bob+(3 if pose=='sit' else 0)
    if pose=='worry':head_y+=2
    if index%2:r(8,head_y-1,17,17,hair)
    r(10,head_y,13,12,hair);r(11,head_y+4,11,9,skin)
    if back:r(10,head_y,13,12,hair)
    else:
        r(10,head_y,13,5,hair);r(10,head_y+3,2,7,hair)
        if side:r(21,head_y+6,2,3,skin);r(19,head_y+6,1,2,'#263a3c')
        elif not(pose=='idle' and phase==2):r(13,head_y+6,2,1,'#263a3c');r(19,head_y+6,2,1,'#263a3c')
        else:r(13,head_y+7,3,1,'#263a3c');r(18,head_y+7,3,1,'#263a3c')
        if pose=='worry':r(13,head_y+5,3,1,hair);r(18,head_y+5,3,1,hair)
        r(15,head_y+10,3,1,'#a36d62')
    r(14,head_y+13,6,3,skin)
    top=20+bob+(3 if pose=='sit' else 0)
    r(9,top,15,14,shirt);r(10,top+1,2,11,'#ffffff');r(14,top,4,3,'#e8e4d3')
    left_y=top+2+gait;right_y=top+2-gait
    if pose in ('stand','sit'):left_y=top+2+(phase%2);right_y=top+2-((phase+1)%2)
    if pose=='cheer':
        r(6,top-6-(phase%2),4,11,shirt);r(23,top-6-(phase%2),4,11,shirt);r(6,top-9-(phase%2),4,4,skin);r(23,top-9-(phase%2),4,4,skin)
    elif pose=='worry':
        r(6,top-4,4,10,shirt);r(23,top-4,4,10,shirt);r(9,head_y+5,4,4,skin);r(21,head_y+5,4,4,skin)
    elif pose=='clap':
        r(7,top+3,7,4,shirt);r(20,top+3,7,4,shirt);r(12+(phase%2),top+3,4,4,skin);r(18-(phase%2),top+3,4,4,skin)
    else:
        r(6,left_y,4,7,shirt);r(23,right_y,4,7,shirt);r(6,left_y+7,4,4,skin);r(23,right_y+7,4,4,skin)
        if pose=='stand':r(25,right_y+3,1,7,'#d8c69a')
    bottom=34+(2 if pose=='sit' else 0)
    lift_left=[0,0,0,0,0,1,2,2][phase] if pose=='walk' else 0
    lift_right=[0,1,2,2,0,0,0,0][phase] if pose=='walk' else 0
    left_color='#465b61' if pose=='walk' and phase>=4 else pants
    right_color='#465b61' if pose=='walk' and phase<4 else pants
    r(10,bottom,6,10+gait-lift_left,left_color);r(18,bottom,6,10-gait-lift_right,right_color)
    r(9,44+gait-lift_left,7,3,'#e7dec9');r(18,44-gait-lift_right,7,3,'#e7dec9')
    return ''.join(shapes)

people_frames={};animations={};groups=[];number=0
for index in range(21):
    art=f'agent_{index:02}' if index<20 else 'user'
    for pose in ('walk','idle','sit','stand','cheer','worry','clap'):
        for direction in (('n','e','s','w') if pose=='walk' else ('n','s')):
            if pose=='walk':assert len({person(index,pose,direction,k) for k in range(8)})==8,'Walking frames must be distinct.'
            keys=[]
            for phase in range(8 if pose=='walk' else 4):
                x=(number%32)*32;y=(number//32)*48;key=f'{art}_{pose}_{direction}_{phase:02}';number+=1
                people_frames[key]=frame(x,y,32,48);keys.append(key);groups.append(f'<g transform="translate({x} {y})">{person(index,pose,direction,phase)}</g>')
            animations[f'{art}_{pose}_{direction}']=keys
save('people.svg',svg(1024,math.ceil(number/32)*48,''.join(groups)))
save_png('people.png',svg(1024,math.ceil(number/32)*48,''.join(groups)))
save('people.json',json.dumps({'frames':people_frames,'animations':animations,'meta':{'image':'people.png','scale':'1','generatedBy':'aurora-original-placeholder-v1'}},ensure_ascii=False,separators=(',',':'))+'\n')

tiles={}
def tile(name,w,h,parts):tiles[name]=(w,h,''.join(parts))
tile('floor_a',32,32,[rect(0,0,32,32,'#c8b69f'),rect(0,0,32,1,'#ddcbb5'),rect(31,0,1,32,'#b3a18c'),rect(6,12,14,1,'#c2ae96'),rect(20,25,8,1,'#cebea9')])
tile('floor_b',32,32,[rect(0,0,32,32,'#c1af98'),rect(0,0,32,1,'#d3c1a9'),rect(31,0,1,32,'#b09d86'),rect(4,24,12,1,'#cbb99f')])
tile('wall',32,48,[rect(0,0,32,44,'#557068'),rect(0,8,32,30,'#6e8a7c'),rect(0,39,32,6,'#344f4a'),rect(0,45,32,3,'#a48d72')])
tile('desk',64,48,[rect(7,33,5,15,'#6c6255'),rect(52,33,5,15,'#6c6255'),rect(0,16,64,20,'#b89972'),rect(0,16,64,4,'#d3b58b'),rect(0,34,64,3,'#88765f'),rect(31,0,27,20,'#30494b'),rect(34,3,21,13,'#9bc7b6'),rect(42,20,5,3,'#3d5653'),rect(35,25,20,4,'#d3cfb8'),rect(7,23,15,8,'#e5dec7'),rect(10,25,9,1,'#8da49a')])
tile('art',64,64,[rect(5,49,5,15,'#715f4e'),rect(53,49,5,15,'#715f4e'),rect(0,34,64,17,'#b89972'),rect(0,34,64,3,'#dcc299'),rect(8,4,29,30,'#837665'),rect(11,6,23,26,'#eee6cf'),rect(45,13,10,21,'#5e7e70'),rect(46,8,2,14,'#be9d63'),rect(52,9,2,14,'#966e65'),rect(40,42,4,4,'#518a7b'),rect(46,42,4,4,'#cb976c'),rect(52,42,4,4,'#aa6d6b')])
tile('booth_back',96,96,[rect(0,0,96,96,'#334e4b'),rect(7,12,82,80,'#6b7968'),rect(0,0,96,9,'#223e3e'),*[rect(x,16,10,29,'#8b9b80') for x in (10,27,44,61,78)],rect(45,46,3,35,'#324b48'),rect(41,40,11,14,'#233b3d'),rect(36,81,22,4,'#465b50')])
tile('booth_front',96,96,[rect(0,0,7,96,'#243f3d'),rect(89,0,7,96,'#243f3d'),rect(0,0,96,8,'#263d3b'),rect(7,8,82,78,'#d6e1c4',.1),rect(0,89,32,7,'#29433e'),rect(64,89,32,7,'#29433e')])
tile('recording',64,64,[rect(5,50,5,14,'#665d50'),rect(54,50,5,14,'#665d50'),rect(0,32,64,20,'#ac9476'),rect(0,32,64,4,'#d2b992'),rect(31,7,2,25,'#425652'),rect(27,2,10,14,'#2c4144'),rect(26,28,13,3,'#4d6258'),rect(6,40,25,6,'#344d4b'),rect(9,41,2,2,'#94bc8d'),rect(15,41,2,2,'#c6a976'),rect(44,39,10,8,'#d7d8c4')])
tile('meeting',96,48,[rect(8,34,6,14,'#74604f'),rect(81,34,6,14,'#74604f'),rect(0,11,96,25,'#a78d70'),rect(0,11,96,4,'#d7bc93'),rect(18,19,21,11,'#e6dec7'),rect(21,21,15,1,'#91a394'),rect(58,20,10,9,'#6a9285'),rect(74,19,6,9,'#e5d9bb')])
tile('editing',64,64,[rect(5,50,5,14,'#6c6255'),rect(53,50,5,14,'#6c6255'),rect(0,33,64,19,'#a78d70'),rect(0,33,64,3,'#d6bb94'),rect(3,7,27,24,'#2b4548'),rect(35,7,27,24,'#2b4548'),rect(6,10,21,17,'#9abda9'),rect(38,10,21,17,'#9abda9'),rect(8,14,12,2,'#456c66'),rect(40,20,15,2,'#678e78'),rect(12,38,40,4,'#c9ccb8')])
tile('coffee',64,64,[rect(0,33,64,31,'#8a8068'),rect(2,35,28,27,'#a39476'),rect(34,35,28,27,'#a39476'),rect(0,30,64,4,'#d4c3a3'),rect(9,5,24,25,'#314d49'),rect(13,9,16,7,'#b4c1a2'),rect(17,20,9,9,'#eee3c9'),rect(44,21,10,9,'#e8ddc5'),rect(52,23,5,5,'#e8ddc5'),rect(16,45,5,2,'#5b6755'),rect(44,45,5,2,'#5b6755')])
tile('shelf',32,64,[rect(0,2,32,62,'#776f58'),rect(3,5,26,24,'#536c5d'),rect(3,34,26,25,'#536c5d'),*[rect(x,9,4,h,c) for x,h,c in [(5,19,'#d7c198'),(11,17,'#b6937a'),(17,20,'#829d87'),(23,18,'#c8b887')]],rect(5,41,20,15,'#d4c2a3')])
tile('plant',32,64,[rect(9,46,17,18,'#aa8766'),rect(7,43,21,5,'#c09d76'),rect(16,9,3,38,'#416a52'),rect(5,12,13,8,'#63896b'),rect(18,5,10,9,'#78986e'),rect(18,25,12,8,'#4c795e'),rect(3,30,14,7,'#5f8d68')])
tile('window',64,64,[rect(0,0,64,64,'#334e47'),rect(5,4,54,53,'#b8d0bb'),rect(5,4,54,22,'#a6c9bf'),rect(8,40,13,16,'#87aa88'),rect(29,35,15,21,'#9bb78d'),rect(47,43,12,13,'#7f9d7a'),rect(30,4,4,53,'#536e5c'),rect(4,29,56,4,'#536e5c'),rect(0,57,64,7,'#bfb89a')])
tile('door',64,32,[rect(2,3,60,26,'#a99273'),rect(4,5,56,3,'#bfa683'),rect(4,14,56,1,'#8c7c65'),rect(4,25,56,2,'#776b56')])
tile('shadow',32,8,[rect(5,0,22,2,'#172e2b',.18),rect(2,2,28,4,'#172e2b',.25),rect(5,6,22,2,'#172e2b',.18)])
tile('note',16,16,[rect(8,1,2,11,'#e7d9ac'),rect(8,1,6,3,'#e7d9ac'),rect(3,10,7,4,'#e7d9ac')])
tile('target',32,16,[rect(4,1,24,2,'#f5deac'),rect(1,4,2,8,'#f5deac'),rect(29,4,2,8,'#f5deac'),rect(4,13,24,2,'#f5deac')])
tile_frames={};tile_parts=[]
for index,(name,(w,h,body)) in enumerate(tiles.items()):
    x=(index%6)*96;y=(index//6)*96;tile_frames[name]=frame(x,y,w,h);tile_parts.append(f'<g transform="translate({x} {y})">{body}</g>')
save('tiles.svg',svg(576,math.ceil(len(tiles)/6)*96,''.join(tile_parts)))
save_png('tiles.png',svg(576,math.ceil(len(tiles)/6)*96,''.join(tile_parts)))
save('tiles.json',json.dumps({'frames':tile_frames,'meta':{'image':'tiles.png','scale':'1','generatedBy':'aurora-original-placeholder-v1'}},separators=(',',':'))+'\n')

furniture=[];stations=[]
for row,y in enumerate((3,6,9,12,15)):
    for col,x in enumerate((2,5,8,11)):
        index=row*4+col;furniture.append({'id':f'desk_{index:02}','frame':'desk','x':x,'y':y,'w':2,'h':1,'collision':'solid'})
        stations.append({'id':f'seat_{index:02}','kind':'desk','x':x+1,'y':y+1,'facing':'n'})
def object_(id,frame,x,y,w,h,collision='solid',**extra):furniture.append({'id':id,'frame':frame,'x':x,'y':y,'w':w,'h':h,'collision':collision,**extra})
def station(id,kind,x,y,facing='n'):stations.append({'id':id,'kind':kind,'x':x,'y':y,'facing':facing})
object_('art_table','art',15,3,2,1);station('art_left','art',15,4);station('art_right','art',16,4)
object_('sound_room','booth_back',15,6,3,3,'rim',foreground='booth_front',behind=True);station('sound_seat','booth',16,7,'s')
object_('record_table','recording',16,10,2,1);station('record_seat','recording',16,11)
object_('edit_table','editing',14,9,2,1);station('edit_seat','editing',14,10)
object_('meeting_table','meeting',15,15,3,1)
for x in (15,16,17):station(f'meeting_{x}','meeting',x,14,'s')
object_('coffee_corner','coffee',16,12,2,1);station('coffee_seat','kitchen',16,13)
for index,x in enumerate((3,8,13)):object_(f'window_{index}','window',x,0,2,1,'none',behind=True)
station('window_seat','window',13,1)
object_('bookcase','shelf',1,2,1,1);object_('fern_left','plant',1,11,1,1);object_('fern_right','plant',18,4,1,1)
object_('entry_door','door',9,17,2,1,'none',behind=True);station('entry','entry',9,16)
floor=['#'*20]+['#'+'.'*18+'#']*16+['#'*9+'..'+'#'*9]
office={'tileSize':32,'width':20,'height':18,'floor':floor,'avatar':{'x':9,'y':14},'furniture':furniture,'stations':stations,'generatedBy':'aurora-original-placeholder-v1'}
save('office.json',json.dumps(office,ensure_ascii=False,indent=2)+'\n')
print(f'{len(people_frames)} actor frames, {len(tile_frames)} tiles/furniture frames; {len(stations)} stations.')
