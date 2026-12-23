import { useEffect, useState } from 'preact/hooks';
import type { Reglages, Vue } from '../../partage/types';
import { Portrait } from '../Bonhommes';
import { Ic, Tuile } from '../dessin';
import { activerNotifications, agir, api, couperNotifications, dire, notificationsActives, notificationsPossibles, useMagasin } from '../magasin';
import { Bascule, Entete, Panneau, Pas, useOccupe } from '../outils';
import { Inviter } from './Accueil';

export function Maison({ vue }: { vue: Vue }) {
  const { installer } = useMagasin();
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
      <Entete titre="La maison" retour="#/" />
      <div class="membres">{vue.membres.map((m) => <div key={m.id}><Portrait m={m} taille={92} /><b>{m.nom}</b><small>{m.id === vue.moi ? 'Toi' : vue.presents.includes(m.id) ? 'En ligne' : 'Absent'}</small></div>)}</div>
      {vue.membres.length < 2 && <Inviter vue={vue} />}
      {installer && <button type="button" class="bloc jaune rangee" onClick={installer}><Tuile n="telecharger" fond="#fff" /><b>Installer l’appli sur le téléphone</b></button>}
      <h2>Nos limites</h2>
      <section class="bloc reglages">
        <Pas nom="Budget plaisir" info="Par mois, à vous deux" valeur={r.budget} pas={10} min={0} max={2000} unite=" €" changer={(budget) => regler({ budget })} />
        <Pas nom="Vœux au Génie" info="Par personne et par semaine" valeur={r.voeuxParSemaine} pas={1} min={0} max={14} changer={(voeuxParSemaine) => regler({ voeuxParSemaine })} />
        <Pas nom="Plafond de points" info="Par personne et par jour" valeur={r.plafond} pas={10} min={30} max={1000} changer={(plafond) => regler({ plafond })} />
        <Pas nom="Prix d’une pioche" info="En bulles" valeur={r.prixPioche} pas={10} min={10} max={1000} changer={(prixPioche) => regler({ prixPioche })} />
        <Pas nom="Coffre du mois" info="Points à réunir à deux" valeur={r.objectif} pas={250} min={250} max={10000} changer={(objectif) => regler({ objectif })} />
      </section>
      <section class="bloc reglages">
        <Bascule nom="Accord de l’autre" info="Quand un vœu l’engage" actif={r.accordAutre} changer={(accordAutre) => regler({ accordAutre })} />
        <Bascule nom="Rappel du soir" info="À 18 h 30, si tu n’as rien fait" actif={r.rappelSoir} changer={(rappelSoir) => regler({ rappelSoir })} />
        <Bascule nom="Nuit tranquille" info="Aucune notification de 21 h à 7 h" actif={r.nuitTranquille} changer={(nuitTranquille) => regler({ nuitTranquille })} />
        {notificationsPossibles() && <Bascule nom="Notifications" info="Sur ce téléphone" actif={notif} changer={(v) => void lancer(async () => { if (v) setNotif(await activerNotifications()); else { await couperNotifications(); setNotif(false); } })} />}
      </section>
      <a class="bloc rangee" href="#/paquet"><Tuile n="cartes" fond="#FFC83D" /><span class="grandit"><b>Composer le paquet</b><small>Les cartes de la Pioche</small></span><Ic n="droite" t={20} /></a>
      <h2>Nouveau téléphone ?</h2>
      <p class="aide">Crée un code pour se reconnecter ailleurs, avec le même personnage. Il est valable 24 heures. Pense à le faire avant de désinstaller l’appli.</p>
      <div class="puces">{vue.membres.map((m) => <button type="button" class="puce" key={m.id} disabled={occupe} onClick={() => reconnecter(m.id, m.nom)}>Code pour {m.nom}</button>)}</div>
      {code && <Panneau titre={`Code pour ${code.nom}`} fermer={() => setCode(null)}><div class="code-grand">{code.code}</div><p>Sur le nouveau téléphone, ouvre l’appli, touche « J’ai un code » et tape ces lettres.</p></Panneau>}
    </main>
  );
}
