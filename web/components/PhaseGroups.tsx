import { useState } from "react";
import type { SessionBlock, SessionGroup } from "../lib/types";
import { deplacerJoueur, effectif, nomGroupe, repartirPhase, sansNom } from "../lib/phase-groups";
import { dureesCircuit, repartirMinutes } from "../lib/phase-stations";
import Sheet from "./Sheet";
import styles from "./PhaseGroups.module.css";

type Props = {
  block: SessionBlock;
  main: SessionGroup[];
  onApply: (groups: SessionGroup[] | undefined, full: boolean) => void;
};

function resume(groups: SessionGroup[]) {
  const count = groups.length;
  const sizes = groups.map(g => g.players);
  const same = sizes.every(n => n === sizes[0]);
  return (count === 1 ? "1 groupe" : count + " groupes") +
    (same ? " de " + sizes[0] : " · " + sizes.join(" / "));
}

function bilanTours(minutes: number[]) {
  if (minutes.length === 1) return "1 passage de " + minutes[0] + " min";
  const identiques = minutes.every(n => n === minutes[0]);
  return minutes.length + " rotations" +
    (identiques ? " de " + minutes[0] : " · " + minutes.join(" + ")) + " min";
}

function ateliers(count: number) {
  return count + (count === 1 ? " atelier" : " ateliers");
}

export default function PhaseGroups(props: Props) {
  const [open, setOpen] = useState(false);
  const groups = props.block.groups ?? props.main;
  const workshop = props.block.kind === "WORKSHOPS";
  return <div className={styles.panel}>
    <button className={styles.opener} type="button" onClick={() => setOpen(true)}>
      <span>
        <small>{workshop ? ateliers(groups.length) + " · " + (props.block.rounds?.length ?? 0) +
          ((props.block.rounds?.length ?? 0) === 1 ? " rotation" : " rotations")
          : props.block.groups ? "Groupes de cette phase" : "Groupes principaux"}</small>
        <strong>{resume(groups)}</strong>
      </span>
      <span className={styles.action}>{workshop ? "Ateliers et groupes" : "Adapter les groupes"}</span>
    </button>
    {props.block.groups?.some(g => g.players === 0) &&
      <p className={styles.warning} role="status">Un groupe est vide. Ajustez la répartition des présents.</p>}
    {open && <PhaseGroupEditor {...props} onClose={() => setOpen(false)} />}
  </div>;
}

type EditorProps = { onClose: () => void } & (Props | {
  main: SessionGroup[];
  block?: undefined;
  onCreate: (groups: SessionGroup[] | undefined, duration: number) => void;
});

export function PhaseGroupEditor(props: EditorProps) {
  const { block, main, onClose } = props;
  const workshop = !block || block.kind === "WORKSHOPS";
  const before = block?.groups ?? main;
  const total = effectif(main);
  const [groups, setGroups] = useState(() => !block && total > 0 && before.some(g => g.players < 1)
    ? repartirPhase(main, Math.min(total, before.length)) : before);
  const [duration, setDuration] = useState("20");
  const [full, setFull] = useState(false);
  const [notice, setNotice] = useState("");
  const count = groups.length;
  const inherited = groups === main;
  const minutes = block ? dureesCircuit(block, count) : repartirMinutes(Number(duration), count);
  const rounds = block?.rounds?.length ?? 0;
  const shrinking = block?.kind === "WORKSHOPS" && count < before.length;
  const invalid = total <= 0 || !count || groups.some(g => g.players < 1) || effectif(groups) !== total;
  const invalidTime = !block && !minutes;
  const labels = groups.map(g => nomGroupe(g).toLocaleLowerCase("fr"));
  const duplicate = new Set(labels).size !== count;

  function resize(n: number) {
    if (n < 1 || (n > total && n >= count)) return;
    setGroups(n === before.length ? before : repartirPhase(main, n));
    setNotice("");
    setFull(n !== before.length && n > rounds);
  }

  function move(from: number, name?: string) {
    return <select value="" className={styles.person} disabled={count < 2}
      aria-label={name ? "Déplacer " + name : "Déplacer un joueur de " + nomGroupe(groups[from])}
      onChange={e => {
        const to = Number(e.target.value);
        setGroups(deplacerJoueur(groups, from, to, name));
        setNotice((name ?? "Un joueur") + " → " + nomGroupe(groups[to]));
      }}>
      <option disabled value="">{name ?? "Déplacer 1 joueur"}</option>
      {groups.map((g, i) => i !== from &&
        <option key={g.id} value={i}>Vers {nomGroupe(g)} ({g.players})</option>)}
    </select>;
  }

  function apply() {
    if (shrinking && !window.confirm(
      "Conserver " + (count === 1 ? "seulement la première station" : "les " + count + " premières stations") +
      " ? Les autres stations et leurs affectations seront retirées de cette phase."
    )) return;
    const result = inherited ? undefined : groups.map(g => {
      const copy = { ...g };
      if (g.name?.trim()) copy.name = g.name.trim();
      else delete copy.name;
      return copy;
    });
    if (props.block) props.onApply(result, full && minutes !== null);
    else if (minutes) props.onCreate(result, Number(duration));
    onClose();
  }

  return <Sheet title={workshop ? "Ateliers et groupes" : "Groupes de cette phase"} onClose={onClose} className={styles.sheet}>
    <p className={styles.intro}>
      <strong>{total} présent{total !== 1 ? "s" : ""}</strong>
      {workshop ? " · Un groupe par atelier" : " · " + block.label}
    </p>
    <p className={styles.hint}>Les groupes de l’équipe et des autres phases restent inchangés.</p>
    <div className={styles.controls}>
      <button type="button" aria-label={workshop ? "Retirer un atelier" : "Retirer un groupe"}
        disabled={count <= 1} onClick={() => resize(count - 1)}>−</button>
      <strong aria-live="polite">
        {workshop ? <>{ateliers(count)}<small>{resume(groups)}</small></> : resume(groups)}
      </strong>
      <button type="button" aria-label={workshop ? "Ajouter un atelier" : "Ajouter un groupe"}
        disabled={count >= total} onClick={() => resize(count + 1)}>+</button>
    </div>
    {!block && <div className={styles.rotation}>
      <label className={styles.duration}>
        Durée du bloc (min)
        <input type="number" inputMode="numeric" min={count} step={1} value={duration}
          onFocus={e => e.currentTarget.select()} onChange={e => setDuration(e.target.value)} />
      </label>
      {minutes && <strong aria-live="polite">{bilanTours(minutes)}</strong>}
      {count > 1 && <small>Chaque groupe passe une fois à chaque atelier.</small>}
    </div>}
    {block && workshop && <div className={styles.rotation}>
      {minutes && <label>
        <input type="checkbox" checked={full} onChange={e => setFull(e.target.checked)} />
        <span>Faire tous les ateliers</span>
      </label>}
      <strong aria-live="polite">{full && minutes ? bilanTours(minutes)
        : rounds + (rounds === 1 ? " rotation conservée" : " rotations conservées")}</strong>
      <small>{block.duration_min ?? "?"} min au total, transitions comprises.</small>
      {count > rounds && !minutes &&
        <small>Vérifiez les durées du bloc. Il faut au moins une minute de travail par atelier pour faire le tour complet.</small>}
    </div>}
    <div className={styles.tools}>
      <button type="button" disabled={total < count || !count} onClick={() => {
        const parts = repartirPhase(groups, count);
        setGroups(parts.map((g, i) => ({...g, name: groups[i].name, id: groups[i].id})));
        setNotice("Groupes rééquilibrés.");
      }}>Rééquilibrer</button>
      <button type="button" disabled={inherited} onClick={() => {
        setGroups(main); setNotice("Groupes principaux rétablis."); setFull(false);
      }}>Reprendre les principaux</button>
    </div>
    {block?.kind === "OPPOSITION" && (block.terrains ?? []).some(t =>
      before.findIndex(g => g.id === t.group_id) >= count) &&
      <p className={styles.warning}>Vous devrez réattribuer les terrains dont le groupe disparaît.</p>}
    <p className={styles.hint}>{groups.some(g => g.joueurs?.length)
      ? "Touchez un prénom pour changer son groupe."
      : "Déplacez un joueur pour ajuster les effectifs."} Les noms des groupes sont modifiables.</p>
    <div className={styles.list}>
      {groups.map((g, i) => <section key={g.id} className={styles.group}>
        <div className={styles.head}>
          <input type="text" maxLength={80} aria-label={"Nom du groupe " + (i + 1)}
            placeholder={"Groupe " + g.id} value={g.name ?? ""} onChange={e =>
              setGroups(groups.map((item, index) => i === index ? {...item, name: e.target.value} : item))
            } />
          <span>{g.players} joueur{g.players !== 1 ? "s" : ""}</span>
        </div>
        {count > 1 && <div className={styles.people}>
          {g.joueurs?.map(n => <span key={n}>{move(i, n)}</span>)}
          {sansNom(g) > 0 && move(i)}
          {!g.players && <span className={styles.warning}>Groupe vide</span>}
        </div>}
        {count === 1 && g.joueurs?.join(", ")}
      </section>)}
    </div>
    <div className={"sheet-footer " + styles.footer}>
      <div role="status" className={invalid || duplicate || invalidTime ? styles.warning : styles.hint}>
        {total < 1 ? "Renseignez l’effectif de la séance." : invalid ?
          "Chaque groupe doit avoir au moins un joueur." : duplicate ?
          "Choisissez des noms de groupe différents." : invalidTime ?
          "Prévoyez au moins " + count + " min, en minutes entières." : notice}
      </div>
      <button type="button" className="apply-btn" onClick={apply}
        disabled={invalid || duplicate || invalidTime}>{block ? "Appliquer à cette phase" : "Créer le bloc"}</button>
    </div>
  </Sheet>;
}
