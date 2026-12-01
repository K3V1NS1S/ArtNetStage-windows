// Editor del profilo della luce selezionata: Generale, Multi-Pixel, Fumo, Colore, Strobo, Gobo, Prisma, canali.
import type { BodyShape, FixtureProfile, FixtureType, PatchedFixture } from '../model/types';
import { BODY_SHAPES, FIXTURE_TYPES } from '../model/types';
import { hasChannel, hasTilt, isMover, isWash, emitsLight, setBarMotorized, setChannelCount, syncPixelConfig } from '../model/profile';
import { Caption, Card, NumField, Segmented, Select, Slider, TextInput } from '../ui/widgets';
import { ChannelTable } from './ChannelTable';
import { ColorModeBox, GoboBox, PixelBox, PrismBox, SmokeBox, StrobeBox, type Mutate } from './OpticsBoxes';

function GeneralBox({ profile, mutate }: { profile: FixtureProfile; mutate: Mutate }) {
  const wash = isWash(profile.type);
  return (
    <Card title="Generale" icon="info">
      <div className="stack">
        <div className="row">
          <span className="label-w">Modello</span>
          <TextInput value={profile.modelName} placeholder="Nome modello" className="grow" onChange={(v) => mutate((p) => { p.modelName = v; })} />
        </div>
        <div className="row">
          <span className="label-w">Tipologia</span>
          <Select<FixtureType>
            value={profile.type}
            width={240}
            options={FIXTURE_TYPES.map((t) => ({ value: t, label: t }))}
            onChange={(t) => mutate((p) => { p.type = t; })}
          />
        </div>
        <div className="row">
          <span className="label-w">Canali</span>
          <NumField
            value={profile.channels.length}
            min={1}
            max={512}
            width={72}
            onChange={(n) =>
              mutate((p) => {
                setChannelCount(p, n);
                syncPixelConfig(p);
              })
            }
          />
          <span className="caption">Numero totale di canali DMX del profilo (1–512)</span>
        </div>
        {isMover(profile.type) && (
          <div className="row">
            <span className="label-w">Pan max</span>
            <NumField value={profile.panRange} min={90} max={1080} step={10} width={88} suffix="°" onChange={(v) => mutate((p) => { p.panRange = v; })} />
            <span className="caption">Escursione Pan massima</span>
          </div>
        )}
        {hasTilt(profile) && (
          <div className="row">
            <span className="label-w">Tilt max</span>
            <NumField value={profile.tiltRange} min={45} max={540} step={5} width={88} suffix="°" onChange={(v) => mutate((p) => { p.tiltRange = v; })} />
            <span className="caption">Escursione Tilt massima</span>
          </div>
        )}
        {wash && (
          <>
            <div className="row">
              <span className="label-w">Corpo</span>
              <Segmented<BodyShape> value={profile.bodyShape} options={BODY_SHAPES.map((b) => ({ value: b, label: b }))} onChange={(b) => mutate((p) => { p.bodyShape = b; })} />
            </div>
            <Caption>Tondo = corpo cilindrico, Rettangolare = cassa. È un dato del profilo: il file resta compatibile con la versione macOS.</Caption>
          </>
        )}
        {profile.type === 'Barra LED Multi-Pixel' && (
          <>
            <div className="row">
              <span className="label-w">Tipo di barra</span>
              <Segmented<boolean>
                value={profile.barMotorized}
                options={[
                  { value: false, label: 'Non motorizzata (fissa)' },
                  { value: true, label: 'Motorizzata (canale Tilt)' },
                ]}
                onChange={(on) => mutate((p) => setBarMotorized(p, on))}
              />
            </div>
            <Caption>
              {profile.barMotorized
                ? "Il canale Tilt (primo canale) inclina l'intera barra attorno al proprio asse longitudinale."
                : 'La barra resta ferma: nessun canale di movimento.'}
            </Caption>
          </>
        )}
        {emitsLight(profile.type) && (
          <div className="row">
            <span className="label-w">Apertura</span>
            <Slider value={profile.beamAngle} min={1} max={70} step={1} width={220} onChange={(v) => mutate((p) => { p.beamAngle = v; })} />
            <span className="mono">{`${Math.round(profile.beamAngle)}°`}</span>
            <span className="caption">Apertura del fascio</span>
          </div>
        )}
      </div>
    </Card>
  );
}

export function ProfileEditor({ fixture, fixtures, mutate }: { fixture: PatchedFixture; fixtures: PatchedFixture[]; mutate: Mutate }) {
  const profile = fixture.profile;
  return (
    <div className="stack profile-editor">
      <GeneralBox profile={profile} mutate={mutate} />
      {(profile.type === 'Barra LED Multi-Pixel' || profile.pixelConfig !== undefined) && <PixelBox profile={profile} mutate={mutate} />}
      {profile.type === 'Macchina del Fumo' && <SmokeBox profile={profile} mutate={mutate} />}
      {profile.type !== 'Barra LED Multi-Pixel' && profile.type !== 'Macchina del Fumo' && <ColorModeBox profile={profile} mutate={mutate} />}
      {hasChannel(profile, 'strobe') && <StrobeBox profile={profile} mutate={mutate} />}
      {hasChannel(profile, 'gobo') && <GoboBox profile={profile} mutate={mutate} />}
      {hasChannel(profile, 'prism') && <PrismBox profile={profile} mutate={mutate} />}
      <ChannelTable fixture={fixture} fixtures={fixtures} mutate={mutate} />
    </div>
  );
}
