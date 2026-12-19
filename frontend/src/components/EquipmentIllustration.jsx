import React from 'react';
import tractor from '../assets/equipment/tractor.jpg';
import batterySprayer from '../assets/equipment/battery-sprayer.jpg';
import strawReaper from '../assets/equipment/straw-reaper.jpg';
import seedDrill from '../assets/equipment/seed-drill.jpg';
import harvester from '../assets/equipment/harvester.jpg';
import waterPump from '../assets/equipment/water-pump.jpg';

const typePhotos = {
  Tractor: {
    src: tractor,
    credit: 'indyraf · Public Domain',
    source: 'https://www.flickr.com/photos/109200699@N03/54202249162',
    position: 'center 67%',
  },
  'Straw Reaper': {
    src: strawReaper,
    credit: 'Windmemories · CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:20230602_Reaper_gathering_wheat_in_Weishi_County.jpg',
    position: 'center 72%',
  },
  'Seed Drill': {
    src: seedDrill,
    credit: 'D H Wright · CC BY 2.0',
    source: 'https://www.flickr.com/photos/59521130@N00/6178602874',
    position: 'center 63%',
  },
  Harvester: {
    src: harvester,
    credit: 'Wikideas1 · CC0',
    source: 'https://commons.wikimedia.org/wiki/File:Corn_combine_harvest_with_grain_cart-4.jpg',
    position: 'center 64%',
  },
};

const toolPhotos = {
  sprayer: {
    src: batterySprayer,
    credit: 'Amuzujoe · CC BY-SA 4.0',
    source: 'https://commons.wikimedia.org/wiki/File:A_farmer_spraying_his_farm.jpg',
    position: 'center 54%',
  },
  pump: {
    src: waterPump,
    credit: 'ABHIJEET · CC BY-SA 3.0',
    source: 'https://commons.wikimedia.org/wiki/File:Bore_well_water_pump_Chinawal.jpg',
    position: 'center 53%',
  },
};

export default function EquipmentIllustration({ equipment }) {
  const name = String(equipment.name || '').toLowerCase();
  const photo = name.includes('sprayer')
    ? toolPhotos.sprayer
    : name.includes('pump')
      ? toolPhotos.pump
      : typePhotos[equipment.type] || typePhotos.Tractor;

  return (
    <>
      <img
        className="equipment-illustration"
        src={photo.src}
        alt={`Photo of ${equipment.name}`}
        style={{ objectPosition: photo.position }}
        loading="lazy"
        decoding="async"
      />
      <a
        className="equipment-image-credit"
        href={photo.source}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Photo credit: ${photo.credit}`}
      >
        {photo.credit}
      </a>
    </>
  );
}
