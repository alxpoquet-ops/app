import { useEffect, useState } from 'preact/hooks';
import type { Reglages, Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Ic, Tuile } from '../dessin';
import { objectifDe } from '../../partage/regles';
import { activerNotifications, agir, api, couperNotifications, dire, notificationsActives, notificationsPossibles, useMagasin } from '../magasin';
import { reglerSons, sonsActifs } from '../sons';
import { Bascule, Entete, Panneau, Pas, useOccupe } from '../outils';
import { Inviter } from './Accueil';

export function Maison({ vue }: { vue: Vue }) {
  const { installer } = useMagasin();
  const [sons, setSons] = useState(sonsActifs());
  const [notif, setNotif] = useState(false);
  const [code, setCode] = useState<{ nom: string; code: string } | null>(null);
  const [occupe, lancer] = useOccupe();
  useEffect(() => { void notificationsActives().then(setNotif); }, []);
  const r = vue.reglages;
  const regler = (reglages: Partial<Reglages>) => void agir({ type: 'reglages.modifier', reglages });
  const reconnecter = (id: string, nom: string) => lancer(async () => {
    const x = await api<{ code: string }>('POST', 'invitation', { membre: id });
    if (x.ok) setCode({ nom, code: x.code }); else dire(x.refus, { erreur: true });
  });
  return (
    <main class="page">
      <Entete titre="La maison" retour="#/salon" />
      <div class="membres">{vue.membres.map((m) => <div key={m.id}><Portrait m={m} taille={92} /><b>{m.nom}</b><small>{m.id === vue.moi ? 'Toi' : vue.presents.includes(m.id) ? 'En ligne' : 'Absent'}</small></div>)}</div>
      {vue.membres.length < 2 && <Inviter vue={vue} />}
      {installer && <button type="button" class="bloc jaune rangee" onClick={installer}><Tuile n="telecharger" fond="#fff" /><b>Installer l’appli sur le téléphone</b></button>}
      <h2>Notre objectif et nos limites</h2>
      <section class="bloc reglages">
        <Pas nom="Objectif de la semaine" info={`${Math.round(objectifDe(vue) / 7)} points par jour, chacun`} valeur={objectifDe(vue)} pas={70} min={70} max={1400} changer={(objectif) => regler({ objectif })} />
        <Pas nom="Budget plaisir" info="Par mois, à vous deux" valeur={r.budget} pas={10} min={0} max={2000} unite=" €" changer={(budget) => regler({ budget })} />
        <Pas nom="Plafond de bulles" info="Par jour. Les points, eux, comptent tous" valeur={r.plafond} pas={10} min={30} max={1000} changer={(plafond) => regler({ plafond })} />
      </section>
      <section class="bloc reglages">
        <Bascule nom="Rappel du soir" info="À 18 h 30, si tu n’as rien fait" actif={r.rappelSoir} changer={(rappelSoir) => regler({ rappelSoir })} />
        <Bascule nom="Nuit tranquille" info="Aucune notification de 21 h à 7 h" actif={r.nuitTranquille} changer={(nuitTranquille) => regler({ nuitTranquille })} />
        <Bascule nom="Sons" info="Sur ce téléphone" actif={sons} changer={(v) => { reglerSons(v); setSons(v); }} />
        {notificationsPossibles() && <Bascule nom="Notifications" info="Sur ce téléphone" actif={notif} changer={(v) => void lancer(async () => { if (v) setNotif(await activerNotifications()); else { await couperNotifications(); setNotif(false); } })} />}
      </section>
      <a class="bloc rangee" href="#/boite"><Tuile n="ticket" fond="#FFC83D" /><span class="grandit"><b>La boîte à bons</b><small>Choisissez ce qu’on peut gagner</small></span><Ic n="droite" t={20} /></a>
      <h2>Nouveau téléphone ?</h2>
      <p class="aide">Crée un code pour se reconnecter ailleurs, avec le même personnage. Il est valable 24 heures. Pense à le faire avant de désinstaller l’appli.</p>
      <div class="puces">{vue.membres.map((m) => <button type="button" class="puce" key={m.id} disabled={occupe} onClick={() => reconnecter(m.id, m.nom)}>Code pour {m.nom}</button>)}</div>
      {code && <Panneau titre={`Code pour ${code.nom}`} fermer={() => setCode(null)}><div class="code-grand">{code.code}</div><p>Sur le nouveau téléphone, ouvre l’appli, touche « J’ai un code » et tape ces lettres.</p></Panneau>}
    </main>
  );
}
