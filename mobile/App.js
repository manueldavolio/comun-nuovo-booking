import React,{useEffect,useRef,useState} from 'react';
import {ActivityIndicator,Alert,AppState,FlatList,Linking,Modal,Pressable,ScrollView,Share,StatusBar,Text,TextInput,View} from 'react-native';
import {SafeAreaProvider,SafeAreaView} from 'react-native-safe-area-context';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {addDays,bookingUrl,dayLabel,euros,fetchCatalog,links,readFavorites,search,shareText} from './catalog.mjs';
import {s,colors} from './styles';

const favoriteKey='tapandplay.public.favorites.v1';
const tabs=['Cerca','Preferiti','Profilo'];
const periods=[['','Ogni ora'],['12:00','Dalle 12'],['17:00','Dalle 17'],['20:00','Dalle 20']];
const shortcuts=[
  ['Le mie prenotazioni',links.reservations],['Centro notifiche',links.alerts],
  ['Impostazioni del profilo',links.profile],['Assistenza e account',links.support],['Privacy',links.privacy]
];

async function openLink(url){
  try{await Linking.openURL(url)}
  catch{Alert.alert('Link non disponibile','Verifica di avere un browser sul dispositivo.')}
}
async function shareSlot(choice){
  try{await Share.share({message:shareText(choice)})}
  catch{Alert.alert('Condivisione non disponibile','Riprova tra poco.')}
}

function Button({label,children,onPress,selected,disabled=false,style}){
  return <Pressable onPress={onPress} disabled={disabled} accessibilityLabel={label} accessibilityRole="button"
    accessibilityState={{selected,disabled}} style={({pressed})=>[s.button,style,pressed&&s.pressed,disabled&&s.disabled]}>
    {children}
  </Pressable>;
}
function Chip({title,current,onPress}){
  return <Button selected={current} onPress={onPress} style={[s.chip,current&&s.selected]}>
    <Text style={[s.emphasis,current&&s.white]}>{title}</Text>
  </Button>;
}
function Strip({children}){
  return <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.strip}>{children}</ScrollView>;
}
function Dates({catalog,onChoose}){
  const {today,date}=catalog;
  const offset=Math.floor((Date.parse(date)-Date.parse(today))/86400000);
  const week=Math.floor(offset/7)*7;
  const dates=Array.from({length:Math.min(7,366-week)},(_,i)=>addDays(today,week+i));
  return <View style={s.stack}>
    <View style={s.between}>
      <Button label="Settimana precedente" disabled={!week} onPress={()=>onChoose(addDays(date,-7))} style={s.arrow}><Text style={s.title}>‹</Text></Button>
      <Text style={[s.emphasis,s.center]} accessibilityRole="header">{dayLabel(date)}</Text>
      <Button label="Settimana successiva" disabled={week+7>365} onPress={()=>onChoose(addDays(today,Math.min(offset+7,365)))} style={s.arrow}><Text style={s.title}>›</Text></Button>
    </View>
    <View style={s.week}>{dates.map(day=>{
      const active=date===day;
      return <Button key={day} label={dayLabel(day)} selected={active} onPress={()=>onChoose(day)} style={[s.date,active&&s.selected]}>
        <Text style={[s.dayName,active&&s.white]}>{day===today?'Oggi':dayLabel(day,{weekday:'short'})}</Text>
        <Text style={[s.strong,active&&s.white]}>{Number(day.slice(-2))}</Text>
      </Button>;
    })}</View>
  </View>;
}

function Venue({venue,saved,toggle,choose}){
  const name=venue.name;
  return <View style={s.card}>
    <View style={s.between}>
      <View style={s.flex}>
        <Text accessibilityRole="header" style={s.title}>{name}</Text>
        <Text style={s.hint}>{[venue.address,venue.city].filter(Boolean).join(' · ')}</Text>
      </View>
      <Button selected={saved} label={(saved?'Rimuovi dai preferiti ':'Aggiungi ai preferiti ')+name} onPress={toggle} style={s.star}>
        <Text style={s.starText}>{saved?'★':'☆'}</Text>
      </Button>
    </View>
    {!venue.groups.length&&<Text style={s.hint}>Nessun orario libero per questo giorno e questa durata.</Text>}
    {venue.groups.map(field=><View key={field.id+'-'+field.sport} style={s.group}>
      <Text style={s.strong}>{field.sport} · {field.name}</Text>
      <Text style={s.hint}>{field.indoor?'Al coperto':'All’aperto'}</Text>
      <Strip>{field.options.map(slot=><Button key={slot.start} label={field.sport+' dalle '+slot.start+' alle '+slot.end+', '+euros(slot.total)}
        style={s.slot} onPress={()=>choose({venue,field,slot})}>
        <Text style={s.hour}>{slot.start}</Text>
        <Text style={s.amount}>{euros(slot.total)}</Text>
      </Button>)}</Strip>
    </View>)}
  </View>;
}

function Details({choice,onClose}){
  const {field,venue,slot,date}=choice;
  return <Modal transparent animationType="slide" onRequestClose={onClose}>
    <View style={s.sheetBackdrop}>
      <SafeAreaView edges={['bottom','left','right']} style={s.sheet}>
        <ScrollView contentContainerStyle={s.pad}>
          <View style={s.between}>
            <Text style={[s.title,s.flex]} accessibilityRole="header">{slot.sport}</Text>
            <Button onPress={onClose}><Text style={s.link}>Chiudi</Text></Button>
          </View>
          <Text style={s.strong}>{venue.name} · {field.name}</Text>
          <Text style={s.hint}>{dayLabel(date)}</Text>
          <View style={s.between}>
            <Text style={s.title}>{slot.start} – {slot.end}</Text>
            <Text style={s.title}>{euros(slot.total)}</Text>
          </View>
          <Text style={s.hint}>Il campo è ancora libero per gli altri giocatori. Sul portale potrai verificare il prezzo aggiornato e confermare la prenotazione.</Text>
          <Button style={s.cta} onPress={()=>openLink(bookingUrl(choice))}><Text style={s.ctaText}>Continua su Tap&Play ↗</Text></Button>
          <Button style={s.chip} onPress={()=>shareSlot(choice)}><Text style={s.link}>Condividi con la squadra</Text></Button>
        </ScrollView>
      </SafeAreaView>
    </View>
  </Modal>;
}

function Profile(){
  return <ScrollView contentContainerStyle={s.pad}>
    <Text style={s.title} accessibilityRole="header">Il mio profilo</Text>
    <Text style={s.hint}>Il tuo account si apre su tapandplay.it nel browser. Accedi lì per gestire prenotazioni e notifiche.</Text>
    <View style={s.card}>{shortcuts.map(([title,url])=>
      <Button key={url} onPress={()=>openLink(url)} style={s.between}>
        <Text style={s.strong}>{title}</Text><Text style={s.link}>↗</Text>
      </Button>)}</View>
    <Text style={s.hint}>I centri preferiti restano su questo dispositivo. Puoi rimuoverli con la stella accanto al nome.</Text>
  </ScrollView>;
}

function Portal(){
  const [tab,setTab]=useState(0);
  const [request,setRequest]=useState({date:null,minutes:60});
  const [catalog,setCatalog]=useState(null),[failed,setFailed]=useState(false);
  const [query,setQuery]=useState(''),[sport,setSport]=useState(''),[after,setAfter]=useState('');
  const [choice,setChoice]=useState(null);
  const [favorites,setFavorites]=useState([]);
  const [loaded,setLoaded]=useState(false);
  const pendingWrite=useRef(Promise.resolve());
  const list=useRef(null);
  const refresh=(patch={})=>{
    setChoice(null);setFailed(false);setCatalog(null);
    setRequest(old=>({...old,...patch}));
  };
  useEffect(()=>{
    let active=true;
    AsyncStorage.getItem(favoriteKey).then(raw=>{
      if(active)setFavorites(readFavorites(raw));
    }).catch(()=>Alert.alert('Preferiti non disponibili','Impossibile leggere le preferenze del dispositivo.'))
      .finally(()=>{if(active)setLoaded(true)});
    const listener=AppState.addEventListener('change',state=>{if(state==='active')refresh()});
    return ()=>{active=false;listener.remove()};
  },[]);
  useEffect(()=>{
    let active=true;
    const controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),15000);
    fetchCatalog(request,controller.signal).then(result=>{
      if(active)setCatalog(result);
    }).catch(()=>{if(active)setFailed(true)}).finally(()=>clearTimeout(timer));
    return ()=>{active=false;controller.abort();clearTimeout(timer)};
  },[request]);

  function toggle(id){
    if(!loaded)return;
    const next=favorites.includes(id)?favorites.filter(i=>i!==id):[...favorites,id];
    setFavorites(next);
    pendingWrite.current=pendingWrite.current.then(()=>AsyncStorage.setItem(favoriteKey,JSON.stringify(next)))
      .catch(()=>Alert.alert('Preferiti temporanei','Non è stato possibile salvarli su questo dispositivo.'));
  }
  function reset(){
    setSport('');setQuery('');setAfter('');
    if(catalog)list.current?.scrollToOffset({offset:0,animated:false});
  }
  const venues=catalog?.venues||[];
  const result=search(venues,{query,sport,after,favorites:tab===1?favorites:null});
  const sports=[...new Set(venues.flatMap(v=>v.fields.flatMap(f=>f.sports)))];
  const noSaved=tab===1&&!venues.some(v=>favorites.includes(v.id));
  const filtered=!!(sport||query||after);
  return <SafeAreaView style={s.screen}>
    <StatusBar barStyle="light-content"/>
    <View style={s.top}>
      <Text style={s.brand}>Tap<Text style={s.accent}>&</Text>Play</Text>
      {tab!==2&&<Button onPress={()=>refresh()} disabled={!failed&&!catalog}><Text style={s.accent}>Aggiorna</Text></Button>}
    </View>
    <View style={s.body}>
      {tab===2?<Profile/>:failed?<View style={s.pad}>
        <Text style={s.title}>Disponibilità da aggiornare</Text>
        <Text style={s.hint}>Controlla la connessione o scegli un nuovo giorno.</Text>
        <Button style={s.cta} onPress={()=>refresh()}><Text style={s.ctaText}>Riprova</Text></Button>
        <Button onPress={()=>refresh({date:null})}><Text style={s.link}>Prima data utile</Text></Button>
      </View>:!catalog?<View style={s.loading}><ActivityIndicator color={colors.blue}/><Text style={s.hint}>Cerco i campi liberi…</Text></View>:
      <FlatList ref={list} data={result} keyExtractor={v=>v.id} keyboardShouldPersistTaps="handled"
        contentContainerStyle={s.pad} onRefresh={()=>refresh()} refreshing={false}
        ListHeaderComponent={<View style={s.stack}>
          <Text style={s.title} accessibilityRole="header">{tab===1?'Centri preferiti':'Trova un campo'}</Text>
          <TextInput value={query} onChangeText={setQuery} accessibilityLabel="Cerca città, centro o sport" placeholder="Città, centro o sport" style={s.input}
            clearButtonMode="always" autoCorrect={false} returnKeyType="search" placeholderTextColor={colors.muted}/>
          <Dates catalog={catalog} onChoose={date=>refresh({date})}/>
          <Strip>{[60,90].map(minutes=><Chip key={minutes} title={minutes+' min'} current={catalog.minutes===minutes}
            onPress={()=>refresh({date:catalog.date,minutes})}/>)}
            {catalog.date!==catalog.today&&<Button style={s.chip} onPress={()=>refresh({date:catalog.today})}><Text style={s.link}>Vai a oggi</Text></Button>}
          </Strip>
          {sports.length>1&&<Strip>{['',...sports].map(x=><Chip key={x} title={x||'Tutti gli sport'} current={sport===x} onPress={()=>setSport(x)}/>)}</Strip>}
          <Strip>{periods.map(([x,title])=><Chip key={x} title={title} current={after===x} onPress={()=>setAfter(x)}/>)}</Strip>
          <View style={s.between}>
            <Text style={s.emphasis} accessibilityLiveRegion="polite">{result.length===1?'1 centro':result.length+' centri'}</Text>
            {filtered&&<Button onPress={reset}><Text style={s.link}>Azzera filtri</Text></Button>}
          </View>
        </View>}
        ListEmptyComponent={<View style={s.card}>
          <Text style={s.strong}>{noSaved?'Nessun centro preferito disponibile':'Nessun campo libero'}</Text>
          <Text style={s.hint}>{noSaved?'Usa la stella accanto al nome del centro per ritrovarlo qui.':'Cambia il giorno, la durata o i filtri di ricerca.'}</Text>
          {noSaved&&<Button style={s.chip} onPress={()=>{reset();setTab(0)}}><Text style={s.link}>Cerca un centro</Text></Button>}
        </View>}
        renderItem={({item})=><Venue venue={item} saved={favorites.includes(item.id)} toggle={()=>toggle(item.id)}
          choose={value=>setChoice({...value,date:catalog.date,minutes:catalog.minutes})}/>}/>}
      <View style={s.nav}>{tabs.map((name,i)=><Button key={name} selected={i===tab} style={[s.tab,i===tab&&s.tabOn]} onPress={()=>{reset();setTab(i)}}>
        <Text style={i===tab?s.link:s.emphasis}>{name}</Text>
      </Button>)}</View>
    </View>
    {choice&&<Details choice={choice} onClose={()=>setChoice(null)}/>}
  </SafeAreaView>;
}

export default function App(){
  return <SafeAreaProvider><Portal/></SafeAreaProvider>;
}
