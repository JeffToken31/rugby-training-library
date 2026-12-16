import { useState } from "react";
import type { SessionBlock, SessionGroup } from "../lib/types";
import { deplacerJoueur, effectif, nomGroupe, repartirPhase, sansNom } from "../lib/phase-groups";
import { minutesTourComplet } from "../lib/phase-stations";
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

export default function PhaseGroups(props: Props) {
  const [open, setOpen] = useState(false);
  const groups = props.block.groups ?? props.main;
  return <div className={styles.panel}>
    <button className={styles.opener} type="button" onClick={() => setOpen(true)}>
      <span>
        <small>{props.block.groups ? "Groupes de cette phase" : "Groupes principaux"}</small>
        <strong>{resume(groups)}</strong>
      </span>
      <span className={styles.action}>Adapter les groupes</span>
    </button>
    {props.block.groups?.some(g => g.players === 0) &&
      <p className={styles.warning} role="status">Un groupe est vide. Ajustez la répartition des présents.</p>}
    {open && <Editor {...props} onClose={() => setOpen(false)} />}
  </div>;
}

function Editor({block, main, onApply, onClose}: Props & {onClose: () => void}) {
  const before = block.groups ?? main;
  const [groups, setGroups] = useState(before);
  const [full, setFull] = useState(false);
  const [notice, setNotice] = useState("");
  const total = effectif(main);
  const count = groups.length;
  const inherited = groups === main;
  const phaseLabel = block.label === "Deux ateliers en rotation" && count !== 2
    ? "Ateliers en rotation" : block.label;
  const minutes = minutesTourComplet(block, count);
  const shrinking = block.kind === "WORKSHOPS" && count < before.length;
  const invalid = total <= 0 || !count || groups.some(g => g.players < 1) || effectif(groups) !== total;
  const labels = groups.map(g => nomGroupe(g).toLocaleLowerCase("fr"));
  const duplicate = new Set(labels).size !== count;

  function resize(n: number) {
    if (n < 1 || (n > total && n >= count)) return;
    setGroups(n === before.length ? before : repartirPhase(main, n));
    setNotice("");
    setFull(false);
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
    onApply(result, full && minutes !== null);
    onClose();
  }

  return <Sheet title="Groupes de cette phase" onClose={onClose} className={styles.sheet}>
    <p className={styles.intro}><strong>{phaseLabel}</strong> · {total} présent{total !== 1 ? "s" : ""}</p>
    <p className={styles.hint}>Les groupes de l’équipe et des autres phases restent inchangés.</p>
    <div className={styles.controls}>
      <button type="button" aria-label="Retirer un groupe" disabled={count <= 1} onClick={() => resize(count - 1)}>−</button>
      <strong aria-live="polite">{resume(groups)}</strong>
      <button type="button" aria-label="Ajouter un groupe" disabled={count >= total} onClick={() => resize(count + 1)}>+</button>
    </div>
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
    {block.kind === "WORKSHOPS" && <div className={styles.rotation}>
      <strong>{count} station{count > 1 ? "s" : ""} · {block.duration_min ?? "?"} min au total</strong>
      {minutes !== null ? <label>
        <input type="checkbox" checked={full} onChange={e => setFull(e.target.checked)} />
        <span>Faire tous les ateliers <b>({count} rotations de {minutes} min)</b></span>
      </label> : null}
      {!full && <small>{block.rounds?.length ?? 0} {(block.rounds?.length ?? 0) === 1 ? "rotation conservée." : "rotations conservées."}
        {count > (block.rounds?.length ?? 0) && minutes === null && " Ajustez les durées et les rotations dans la phase si besoin."}
      </small>}
    </div>}
    {block.kind === "OPPOSITION" && (block.terrains ?? []).some(t =>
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
      <div role="status" className={invalid || duplicate ? styles.warning : styles.hint}>
        {total < 1 ? "Renseignez l’effectif de la séance." : invalid ?
          "Chaque groupe doit avoir au moins un joueur." : duplicate ?
          "Choisissez des noms de groupe différents." : notice}
      </div>
      <button type="button" className="apply-btn" onClick={apply}
        disabled={invalid || duplicate}>Appliquer à cette phase</button>
    </div>
  </Sheet>;
}
