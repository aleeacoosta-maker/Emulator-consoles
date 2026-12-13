import os, struct, io, sys, pycdlib, shutil
out = sys.argv[1]; shutil.rmtree(out, ignore_errors=True); os.makedirs(out)
def sfo(d):
    keys=b''; data=b''; idx=b''
    for k,v in d.items():
        vb=v.encode()+b'\0'; ml=(len(vb)+3)//4*4
        idx+=struct.pack('<HHIII',len(keys),0x0204,len(vb),ml,len(data))
        keys+=k.encode()+b'\0'; data+=vb.ljust(ml,b'\0')
    keys=keys.ljust((len(keys)+3)//4*4,b'\0')
    ks=0x14+len(idx); ds=ks+len(keys)
    return b'\0PSF'+struct.pack('<IIII',0x101,ks,ds,len(d))+idx+keys+data
def iso(path, files, dirs=()):
    i=pycdlib.PyCdlib(); i.new()
    for d in dirs: i.add_directory('/'+d)
    for name,content in files.items():
        i.add_fp(io.BytesIO(content),len(content),'/'+name+';1')
    i.write(path); i.close()
os.makedirs(f'{out}/ps2'); iso(f'{out}/ps2/Gran Aventura (Europe).iso',{'SYSTEM.CNF':b'BOOT2 = cdrom0:\\SLES_523.45;1\r\nVER = 1.00\r\n'})
os.makedirs(f'{out}/ps1'); iso(f'{out}/ps1/tmp.iso',{'SYSTEM.CNF':b'BOOT = cdrom:\\SCUS_944.26;1\r\n'})
# convertir a BIN modo 2 (2352 bytes por sector) + CUE
raw=open(f'{out}/ps1/tmp.iso','rb').read(); os.remove(f'{out}/ps1/tmp.iso')
with open(f'{out}/ps1/Juego Uno (USA).bin','wb') as f:
    for s in range(len(raw)//2048):
        f.write(b'\0'*24+raw[s*2048:(s+1)*2048]+b'\0'*280)
open(f'{out}/ps1/Juego Uno (USA).cue','w').write('FILE "Juego Uno (USA).bin" BINARY\n  TRACK 01 MODE2/2352\n    INDEX 01 00:00:00\n')
os.makedirs(f'{out}/psp'); iso(f'{out}/psp/psp_game.iso',{'UMD_DATA.BIN':b'ULES01234|',**{}},dirs=['PSP_GAME'])
i=pycdlib.PyCdlib(); i.open(f'{out}/psp/psp_game.iso'); s=sfo({'TITLE':'Héroes Portátiles','DISC_ID':'ULES01234'}); i.add_fp(io.BytesIO(s),len(s),'/PSP_GAME/PARAM.SFO;1'); i.write(f'{out}/psp/Heroes.iso'); i.close(); os.remove(f'{out}/psp/psp_game.iso')
os.makedirs(f'{out}/ps3iso'); iso(f'{out}/ps3iso/ps3.iso',{'PS3_DISC.SFB':b'.SFB'})
gc=bytearray(0x1000); gc[0:6]=b'GXXE01'; gc[0x1C:0x20]=struct.pack('>I',0xC2339F3D); gc[0x20:0x30]=b'Cubo Fantastico\0'
os.makedirs(f'{out}/nin'); open(f'{out}/nin/cubo.iso','wb').write(gc)
wii=bytearray(0x1000); wii[0:6]=b'RXXP01'; wii[0x18:0x1C]=struct.pack('>I',0x5D1C9EA3); wii[0x20:0x2A]=b'Wii Deport'
open(f'{out}/nin/wii.iso','wb').write(wii)
rvz=bytearray(0x200); rvz[0:4]=b'RVZ\x01'; rvz[0x48:0x4C]=struct.pack('>I',2); rvz[0x58:0x58+0x80]=bytes(wii[:0x80]); open(f'{out}/nin/comp.rvz','wb').write(rvz)
wb=bytearray(0x400); wb[0:4]=b'WBFS'; wb[8]=9; wb[512:512+0x80]=wii[:0x80]; open(f'{out}/nin/w.wbfs','wb').write(wb)
# PS4 carpeta
p4=f'{out}/consolas/PS4/CUSA00001'; os.makedirs(p4+'/sce_sys'); open(p4+'/eboot.bin','wb').write(b'\x7fELF'); open(p4+'/sce_sys/param.sfo','wb').write(sfo({'TITLE':'Aventura Cuatro','TITLE_ID':'CUSA00001'}))
# PS3 carpeta de disco
p3=f'{out}/consolas/PS3/BLES00001'; os.makedirs(p3+'/PS3_GAME/USRDIR'); open(p3+'/PS3_GAME/USRDIR/EBOOT.BIN','wb').write(b'SCE'); open(p3+'/PS3_GAME/PARAM.SFO','wb').write(sfo({'TITLE':'Tres Reinos','TITLE_ID':'BLES00001'}))
os.makedirs(f'{out}/retro'); open(f'{out}/retro/Super_Salto [!].nes','wb').write(b'NES\x1a'+b'\0'*100)
md=bytearray(0x400); md[0x100:0x104]=b'SEGA'; open(f'{out}/retro/Erizo.bin','wb').write(md)
open(f'{out}/retro/notas.txt','w').write('x')
open(f'{out}/retro/basura.bin','wb').write(b'\0'*4096)
