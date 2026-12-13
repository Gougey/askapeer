-- Paediatric and adolescent conditions: Andy's list of 161, decided December 2026.
--
-- His answers to the six review questions (review page C4HUUwnCsDsiRw49JjpKG3):
--   1. The 44 congenital, syndromic and neuromuscular conditions are left out: rarely seen in
--      this practice.
--   2. Conditions sit under their body region, not in a paediatric area. Those that belong to
--      no one region go in four small groups: Alignment (Lower Limb), and Growth and
--      development, Bone tumours and cysts, and Bone infection and inflammation (Systemic).
--      The groups are `navigational` (0045), so the classifier skips them: as names they are
--      ordinary words, and "Alignment" alone matched 43 local papers.
--   3. One tag per condition, no grades: Salter-Harris types I–V are one tag, and the JIA
--      subtypes are search terms on Juvenile idiopathic arthritis.
--   4. "Juvenile" and "paediatric" versions of existing conditions are search terms on them. The
--      six with nothing to attach to become tags without the prefix (Radial head fracture),
--      keeping the paediatric wording as a search term.
--   5. Hip dysplasia and Acetabular dysplasia were both DDH. One tag, kept under Hip, with the
--      other name as a search term. Its papers move with it; on live it had no posts or
--      interests (checked 13 December 2026).
--   6. The Fredericson and Meyerding grades, "Spinal muscular imbalance" and "Paediatric gait
--      abnormality" are left out.
--
-- 59 new conditions and 4 groups; nothing deleted, one tag retired (the merge).
--
-- ⚠️ No full reclassify, as in 0064. A new tag starts with no papers, and new search terms on
-- an existing tag only ever add matches, so only the papers mentioning the new wording need the
-- classifier: `node dist/cli/pilot.js reclassify-matching` with the terms listed in the PR.
--
-- Ids are uuid5 over the tag's path, as in 0030.
DO $$
DECLARE
  wrong int;
BEGIN
  SELECT count(*) INTO wrong
    FROM (VALUES
      ('07db3349-313f-5da1-a0c7-ac42ca92ca75'::uuid, 'Acetabular dysplasia'),
      ('0948b18a-8e6b-5a70-a425-4ed5c6ef1520'::uuid, 'Flat foot (pes planus)'),
      ('1f10718a-08d0-5a73-9093-d666f252b0d5'::uuid, 'Other'),
      ('2325faae-66c6-556e-b573-9f46b19e072e'::uuid, 'Pelvis and Pelvic Floor MSK conditions'),
      ('26d9ec9f-706d-5f93-bf4b-76f82175c04d'::uuid, 'Elbow'),
      ('28919163-48cd-5595-8726-2f987e3f5219'::uuid, 'Elbow dislocation'),
      ('31915ee3-bbfa-5f2d-9084-fbcb45e2374e'::uuid, 'Other'),
      ('31cc56a7-b19a-53c2-8067-d3e83674aa12'::uuid, 'Meniscus'),
      ('38079cbb-869c-5cf5-ba63-3b5356c5180f'::uuid, 'Lower Limb MSK conditions'),
      ('3a1e8c85-37b2-5e1d-b017-1aa0c4e01332'::uuid, 'Hip'),
      ('3c28b3c8-a149-594b-bb18-b79161a0cc90'::uuid, 'AIIS apophysitis'),
      ('45db9986-804d-56a8-b2ae-dc2fed9048ca'::uuid, 'AIIS avulsion fracture'),
      ('496e1bfe-b887-5aa5-9496-2452bef87722'::uuid, 'Ligaments'),
      ('55cf0769-c5bb-5938-b4cc-72640d8cb130'::uuid, 'Hallux valgus'),
      ('5c8342ac-ebf7-5f90-b5bf-f7516795e92d'::uuid, 'Hip dysplasia'),
      ('601a23a7-0869-5d3f-ae8e-3c5e496c09f8'::uuid, 'Ilium'),
      ('612276ed-02d5-5554-af51-990b6edad8a1'::uuid, 'Psoriatic arthritis'),
      ('65411f3b-488b-5f78-97cd-5bac742fbdf8'::uuid, 'Spondyloarthritis'),
      ('72a6f2f1-fc56-50d8-8224-10cab92e5e25'::uuid, 'Iliac apophysitis'),
      ('75f1c814-ea3c-502b-88de-c2362d8ee7b4'::uuid, 'Femoral neck stress fracture'),
      ('7868f5d9-667b-5e84-b08f-f8a95e2ab539'::uuid, 'ASIS apophysitis'),
      ('7d28d073-e995-5f8d-9d23-c146fdbf5ac1'::uuid, 'Juvenile idiopathic arthritis'),
      ('7d9d5ca0-ab75-5ece-97f7-ad2e072a3646'::uuid, 'Osteochondritis dissecans'),
      ('8c544783-6ffb-5aa0-b7eb-4d947d76cb59'::uuid, 'Lumbar bone conditions'),
      ('9fbf1502-f994-50b6-bde7-e0b6feb7d3ba'::uuid, 'Patellar instability'),
      ('a0766b13-5f89-5831-b76b-aa97a17bb252'::uuid, 'Knee tendons'),
      ('a1b6ca97-7df6-562a-911a-3913f44449e2'::uuid, 'Sever''s disease'),
      ('ae5bd169-fc04-5d7f-b01e-360f8f6d0ebf'::uuid, 'Connective tissue and autoimmune disease'),
      ('b9288f0a-225a-576a-a839-367ec3cc7253'::uuid, 'Systemic and Inflammatory Conditions'),
      ('bfac05dd-4702-5197-bd3c-31e19c05bce3'::uuid, 'Scheuermann''s disease'),
      ('c0b540f2-6925-52e4-8b8f-5b8b3bf6ba33'::uuid, 'Metabolic and bone-density disease'),
      ('c96fdb6a-459e-5bf1-8584-bbe542cb74cb'::uuid, 'Scoliosis'),
      ('e3f55528-6405-5e9b-8add-5d1110fdc21b'::uuid, 'Dermatomyositis'),
      ('e70c1bf1-1ad6-5942-9fd2-c3614cab194b'::uuid, 'Cartilage'),
      ('ed7bfd0c-cf8f-5dc1-ab80-09b6fe986c1c'::uuid, 'Foot'),
      ('f500a104-ba77-5ba7-ad40-b57708864c3c'::uuid, 'Pubis'),
      ('fc1885f4-5e6a-513a-b61c-5081c84baa99'::uuid, 'ASIS avulsion fracture'),
      ('fcb9fc93-a48b-5d26-b731-84e82c44da76'::uuid, 'Hallux rigidus')
    ) AS want(id, name)
   WHERE NOT EXISTS (SELECT 1 FROM community.tags t
                      WHERE t.id = want.id AND t.name = want.name AND t.retired_at IS NULL);
  IF wrong > 0 THEN
    RAISE EXCEPTION '0069: % tag(s) are not what this migration expects', wrong;
  END IF;
END $$;--> statement-breakpoint

-- The four new groups.
INSERT INTO community.tags (id, name, facet, parent_id, synonyms, sort_order, navigational) VALUES
  ('bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', 'Alignment', 'pathology', '38079cbb-869c-5cf5-ba63-3b5356c5180f', '{}'::text[], 90, true),
  ('a2742249-85ae-5123-aea6-98e4093f1f60', 'Growth and development', 'pathology', 'b9288f0a-225a-576a-a839-367ec3cc7253', '{}'::text[], 91, true),
  ('4bc24a1b-7f40-5873-b78d-31a19707421a', 'Bone tumours and cysts', 'pathology', 'b9288f0a-225a-576a-a839-367ec3cc7253', '{}'::text[], 92, true),
  ('66963bb8-4b19-5757-8ffe-79c6482c5497', 'Bone infection and inflammation', 'pathology', 'b9288f0a-225a-576a-a839-367ec3cc7253', '{}'::text[], 93, true);--> statement-breakpoint

-- The 59 new conditions.
INSERT INTO community.tags (id, name, facet, parent_id, synonyms, scope_terms, sort_order) VALUES
  ('04e73d3f-f6dd-52ae-8adf-f4555b7d39da', 'Salter-Harris (growth plate) fracture', 'pathology', 'a2742249-85ae-5123-aea6-98e4093f1f60', ARRAY['salter-harris fracture', 'salter harris', 'growth plate fracture', 'physeal fracture']::text[], '{}'::text[], 100),
  ('696e9e20-f9f2-50cb-a8aa-216b7fac0762', 'Physeal stress injury', 'pathology', 'a2742249-85ae-5123-aea6-98e4093f1f60', ARRAY['growth plate stress injury', 'physeal stress reaction']::text[], '{}'::text[], 101),
  ('7d9e70d1-26d8-5228-9a1c-fb7fd7b4beaa', 'Physeal widening', 'pathology', 'a2742249-85ae-5123-aea6-98e4093f1f60', ARRAY['growth plate widening']::text[], '{}'::text[], 102),
  ('875c3b04-fb0e-5bbe-a18d-7df0262ed3e0', 'Growth plate arrest', 'pathology', 'a2742249-85ae-5123-aea6-98e4093f1f60', ARRAY['physeal arrest']::text[], '{}'::text[], 103),
  ('b9e3cd4d-43d4-5a91-9484-0092f3e697e2', 'Premature physeal closure', 'pathology', 'a2742249-85ae-5123-aea6-98e4093f1f60', ARRAY['premature growth plate closure']::text[], '{}'::text[], 104),
  ('b1578754-757a-50c6-b5ed-015e80f603b1', 'Physeal bar', 'pathology', 'a2742249-85ae-5123-aea6-98e4093f1f60', ARRAY['physeal bar formation', 'physeal bridge', 'bony bar']::text[], '{}'::text[], 105),
  ('32848070-24e8-5777-b0d8-8cc264519ca5', 'Muscle contracture', 'pathology', 'a2742249-85ae-5123-aea6-98e4093f1f60', ARRAY['paediatric muscle contracture', 'pediatric muscle contracture']::text[], '{}'::text[], 106),
  ('58363a8e-eea5-5dfd-bb22-9a5e1dca8f47', 'Developmental coordination disorder', 'pathology', 'a2742249-85ae-5123-aea6-98e4093f1f60', ARRAY['dyspraxia']::text[], '{}'::text[], 107),
  ('df675468-61ca-585d-ab89-39809b77d8e4', 'Limb length discrepancy', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', ARRAY['leg length discrepancy', 'leg length inequality', 'limb length inequality']::text[], '{}'::text[], 100),
  ('e559429c-4715-54f0-907d-6a54f7329033', 'Angular limb deformity', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', ARRAY['angular deformity']::text[], '{}'::text[], 101),
  ('4d4e4c4b-56d4-5977-affa-de9336cca0a7', 'Genu valgum', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', ARRAY['knock knees', 'knock-knee']::text[], '{}'::text[], 102),
  ('07295c98-fed3-5f85-bd0c-c90bf04f1110', 'Genu varum', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', ARRAY['bow legs', 'bowlegs', 'bow-legged']::text[], '{}'::text[], 103),
  ('5de0ea0d-1a00-576f-92d1-12eba7eca699', 'Genu recurvatum', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', '{}'::text[], '{}'::text[], 104),
  ('6e6355d5-3638-58aa-a299-bd3d5ad2ab86', 'Rotational limb deformity', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', ARRAY['rotational deformity', 'torsional deformity']::text[], '{}'::text[], 105),
  ('714be4f4-e3f4-575d-b5b6-5cbd06fcdd9c', 'Femoral anteversion', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', ARRAY['femoral antetorsion']::text[], '{}'::text[], 106),
  ('4e5bd1be-31e9-5aa0-89a1-bd24f9ebe496', 'Femoral retroversion', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', '{}'::text[], '{}'::text[], 107),
  ('66169bd8-33f5-5582-8fbb-9b3f40e5a541', 'Internal tibial torsion', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', '{}'::text[], '{}'::text[], 108),
  ('2382393c-dc36-52ba-b697-f118e4b237c1', 'External tibial torsion', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', '{}'::text[], '{}'::text[], 109),
  ('3d6783e9-9b2b-5ad3-a2c6-9dd9f1dda03f', 'Blount''s disease', 'pathology', 'bcb92fe3-d2b0-5b4d-9886-ba4c8f2f5672', ARRAY['blount disease', 'tibia vara']::text[], '{}'::text[], 110),
  ('459c7744-6afc-5419-b532-8d34cbe79c1d', 'Greater trochanteric apophysitis', 'pathology', '3a1e8c85-37b2-5e1d-b017-1aa0c4e01332', ARRAY['greater trochanter apophysitis']::text[], '{}'::text[], 100),
  ('512b71a0-a084-5cb5-85d7-94211a946436', 'Lesser trochanter apophysitis', 'pathology', '3a1e8c85-37b2-5e1d-b017-1aa0c4e01332', ARRAY['lesser trochanteric apophysitis', 'lesser trochanter avulsion']::text[], '{}'::text[], 101),
  ('f2b433f6-bd60-5a1e-981d-70ed68f3d186', 'Perthes'' disease', 'pathology', '3a1e8c85-37b2-5e1d-b017-1aa0c4e01332', ARRAY['perthes disease', 'legg-calve-perthes', 'legg-calvé-perthes']::text[], '{}'::text[], 102),
  ('ab9a7012-1eeb-5455-bc6a-b617e5b28cc3', 'Slipped upper femoral epiphysis (SUFE)', 'pathology', '3a1e8c85-37b2-5e1d-b017-1aa0c4e01332', ARRAY['slipped capital femoral epiphysis', 'scfe']::text[], '{}'::text[], 103),
  ('407ccf3c-ce4d-5b0c-a04d-81baada7f45d', 'Femoral head osteonecrosis', 'pathology', '3a1e8c85-37b2-5e1d-b017-1aa0c4e01332', ARRAY['osteonecrosis of the femoral head', 'avascular necrosis of the femoral head', 'femoral head avascular necrosis']::text[], '{}'::text[], 104),
  ('6d9bf139-f32c-5a1b-aefe-e051ea4f7bf9', 'Transient synovitis of the hip', 'pathology', '3a1e8c85-37b2-5e1d-b017-1aa0c4e01332', ARRAY['transient synovitis', 'irritable hip']::text[], '{}'::text[], 105),
  ('72a8b31e-4361-5896-9753-faf77302d465', 'Hip effusion', 'pathology', '3a1e8c85-37b2-5e1d-b017-1aa0c4e01332', ARRAY['hip joint effusion', 'paediatric hip effusion', 'pediatric hip effusion']::text[], '{}'::text[], 106),
  ('28185753-fefe-5be3-af0c-dd799e9f2d5b', 'Osgood-Schlatter disease', 'pathology', 'a0766b13-5f89-5831-b76b-aa97a17bb252', ARRAY['osgood-schlatter', 'tibial tubercle apophysitis', 'tibial tuberosity apophysitis']::text[], '{}'::text[], 100),
  ('efec273e-5336-566b-a43a-a130a445c88a', 'Sinding-Larsen-Johansson syndrome', 'pathology', 'a0766b13-5f89-5831-b76b-aa97a17bb252', ARRAY['sinding-larsen-johansson', 'inferior pole patellar apophysitis']::text[], '{}'::text[], 101),
  ('8ffaa406-906a-53b3-ad72-2a0331c312c9', 'Tibial tubercle avulsion fracture', 'pathology', '1f10718a-08d0-5a73-9093-d666f252b0d5', ARRAY['tibial tuberosity avulsion']::text[], '{}'::text[], 100),
  ('e5b128c5-34de-58c3-9104-253714314b65', 'Patellar sleeve fracture', 'pathology', '1f10718a-08d0-5a73-9093-d666f252b0d5', ARRAY['patellar sleeve avulsion']::text[], '{}'::text[], 101),
  ('381b23e5-951a-5f0e-af64-73b74b1e9b6d', 'Bipartite patella', 'pathology', '1f10718a-08d0-5a73-9093-d666f252b0d5', '{}'::text[], '{}'::text[], 102),
  ('b975a80e-e729-515e-b96c-269fa2a15d27', 'Tibial spine avulsion fracture', 'pathology', '496e1bfe-b887-5aa5-9496-2452bef87722', ARRAY['tibial eminence fracture', 'tibial eminence avulsion', 'tibial spine fracture', 'paediatric acl avulsion', 'pediatric acl avulsion']::text[], '{}'::text[], 100),
  ('a29acc13-0c3e-54d0-b587-f2e688cd86b4', 'Subchondral plate fracture', 'pathology', 'e70c1bf1-1ad6-5942-9fd2-c3614cab194b', '{}'::text[], '{}'::text[], 100),
  ('069b8448-6fa7-5af9-a3bf-8a1f950d82fc', 'Discoid lateral meniscus', 'pathology', '31cc56a7-b19a-53c2-8067-d3e83674aa12', ARRAY['discoid meniscus']::text[], '{}'::text[], 100),
  ('7b933aa9-deda-562f-abed-248fe1885188', 'Iselin disease', 'pathology', 'ed7bfd0c-cf8f-5dc1-ab80-09b6fe986c1c', ARRAY['iselin''s disease', 'fifth metatarsal apophysitis']::text[], '{}'::text[], 100),
  ('d6ca8557-2950-51a9-99b3-5a9309887b09', 'Tarsal coalition', 'pathology', 'ed7bfd0c-cf8f-5dc1-ab80-09b6fe986c1c', ARRAY['calcaneonavicular coalition', 'talocalcaneal coalition']::text[], '{}'::text[], 101),
  ('d6389e83-6f01-56d5-a1ae-c400712a11bb', 'Accessory navicular syndrome', 'pathology', 'ed7bfd0c-cf8f-5dc1-ab80-09b6fe986c1c', ARRAY['accessory navicular', 'os naviculare']::text[], '{}'::text[], 102),
  ('b905f614-2ef3-57df-a4fd-783fdc09315b', 'Köhler disease', 'pathology', 'ed7bfd0c-cf8f-5dc1-ab80-09b6fe986c1c', ARRAY['kohler disease', 'kohler''s disease', 'köhler''s disease']::text[], '{}'::text[], 103),
  ('327245b8-115f-53b3-abf3-5cbb38505492', 'Pubic apophysitis', 'pathology', 'f500a104-ba77-5ba7-ad40-b57708864c3c', '{}'::text[], '{}'::text[], 100),
  ('db38547a-6814-593d-9f42-811559b58e50', 'Pelvic apophyseal avulsion fracture', 'pathology', '2325faae-66c6-556e-b573-9f46b19e072e', ARRAY['pelvic avulsion fracture', 'apophyseal avulsion fracture']::text[], '{}'::text[], 100),
  ('e4c8c953-66de-59b8-8f2f-1a0809568c8f', 'Iliac crest avulsion fracture', 'pathology', '601a23a7-0869-5d3f-ae8e-3c5e496c09f8', ARRAY['iliac crest avulsion']::text[], '{}'::text[], 100),
  ('f596b45d-76c5-531d-9687-5fb3c4555424', 'Adolescent idiopathic scoliosis', 'pathology', '31915ee3-bbfa-5f2d-9084-fbcb45e2374e', ARRAY['adolescent scoliosis']::text[], '{}'::text[], 100),
  ('e4befe2e-619a-5b8b-affd-4892a500da57', 'Pedicle stress response', 'pathology', '8c544783-6ffb-5aa0-b7eb-4d947d76cb59', ARRAY['pedicle stress reaction']::text[], '{}'::text[], 100),
  ('d22b5261-96a8-5734-943f-63c089a71875', 'Pedicle stress fracture', 'pathology', '8c544783-6ffb-5aa0-b7eb-4d947d76cb59', '{}'::text[], '{}'::text[], 101),
  ('2aefa2f5-9efd-5030-af00-c24de421bab4', 'Nursemaid''s elbow', 'pathology', '26d9ec9f-706d-5f93-bf4b-76f82175c04d', ARRAY['pulled elbow', 'radial head subluxation']::text[], '{}'::text[], 100),
  ('67a43cfc-1408-5b06-9efe-a92495e94fd8', 'Radial head fracture', 'pathology', '26d9ec9f-706d-5f93-bf4b-76f82175c04d', ARRAY['paediatric radial head fracture', 'pediatric radial head fracture']::text[], '{}'::text[], 101),
  ('507511c8-7098-5466-8eaf-d38b7cd108f8', 'Supracondylar humerus fracture', 'pathology', '26d9ec9f-706d-5f93-bf4b-76f82175c04d', ARRAY['supracondylar fracture', 'supracondylar humeral fracture']::text[], ARRAY['humerus', 'humeral', 'elbow']::text[], 102),
  ('e6da1044-bac5-5c75-ae73-0dae87efc3ff', 'Lateral condyle fracture of the humerus', 'pathology', '26d9ec9f-706d-5f93-bf4b-76f82175c04d', ARRAY['lateral condyle fracture', 'lateral humeral condyle fracture']::text[], ARRAY['humerus', 'humeral', 'elbow']::text[], 103),
  ('15652a24-5509-5506-bdd3-c3765c5038a7', 'Medial epicondyle avulsion fracture', 'pathology', '26d9ec9f-706d-5f93-bf4b-76f82175c04d', ARRAY['medial epicondyle fracture', 'medial epicondyle avulsion']::text[], ARRAY['humerus', 'humeral', 'elbow']::text[], 104),
  ('e558108d-6b62-5e83-970f-6b4051c289b4', 'Hypermobile Ehlers-Danlos syndrome', 'pathology', 'ae5bd169-fc04-5d7f-b01e-360f8f6d0ebf', ARRAY['hypermobile eds', 'heds', 'ehlers-danlos syndrome', 'paediatric hypermobile ehlers-danlos syndrome']::text[], '{}'::text[], 100),
  ('7776fc4c-7d0b-510c-968e-2c26873e8776', 'Non-ossifying fibroma', 'pathology', '4bc24a1b-7f40-5873-b78d-31a19707421a', ARRAY['nonossifying fibroma', 'fibrous cortical defect']::text[], '{}'::text[], 100),
  ('bf5ce100-7298-514a-b304-7a1e821b26be', 'Unicameral bone cyst', 'pathology', '4bc24a1b-7f40-5873-b78d-31a19707421a', ARRAY['simple bone cyst']::text[], '{}'::text[], 101),
  ('0cc09941-0b40-53c0-8433-3d4906be9a20', 'Aneurysmal bone cyst', 'pathology', '4bc24a1b-7f40-5873-b78d-31a19707421a', '{}'::text[], '{}'::text[], 102),
  ('5fdefdf2-19ad-53b3-88b2-4740d81501ee', 'Osteochondroma', 'pathology', '4bc24a1b-7f40-5873-b78d-31a19707421a', ARRAY['osteochondromas']::text[], '{}'::text[], 103),
  ('087b9f85-3fc6-595d-b504-2c0812f374ce', 'Multiple hereditary exostoses', 'pathology', '4bc24a1b-7f40-5873-b78d-31a19707421a', ARRAY['hereditary multiple exostoses', 'multiple osteochondromas', 'diaphyseal aclasis']::text[], '{}'::text[], 104),
  ('68ec4d66-1d44-5e55-a152-d465a121bae7', 'Osteomyelitis', 'pathology', '66963bb8-4b19-5757-8ffe-79c6482c5497', ARRAY['paediatric osteomyelitis', 'pediatric osteomyelitis']::text[], '{}'::text[], 100),
  ('e6014c46-87bd-5c0a-bc8b-cc9ffc7ed003', 'Chronic non-bacterial osteomyelitis (CNO)', 'pathology', '66963bb8-4b19-5757-8ffe-79c6482c5497', ARRAY['chronic nonbacterial osteomyelitis']::text[], '{}'::text[], 101),
  ('fc3e7e50-491e-592b-8969-3290a787277f', 'Chronic recurrent multifocal osteomyelitis (CRMO)', 'pathology', '66963bb8-4b19-5757-8ffe-79c6482c5497', '{}'::text[], '{}'::text[], 102),
  ('5fbd378f-1eb8-52e2-aadf-b5880e150713', 'Bone infarction', 'pathology', 'c0b540f2-6925-52e4-8b8f-5b8b3bf6ba33', ARRAY['bone infarct', 'juvenile bone infarction']::text[], '{}'::text[], 100);--> statement-breakpoint

-- Search terms on tags that already exist. Appended, never replacing what is there.
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['calcaneal apophysitis', 'calcaneal apophyseal injury']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = 'a1b6ca97-7df6-562a-911a-3913f44449e2';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['iliac crest apophysitis']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '72a6f2f1-fc56-50d8-8224-10cab92e5e25';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['anterior superior iliac spine apophysitis']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '7868f5d9-667b-5e84-b08f-f8a95e2ab539';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['anterior inferior iliac spine apophysitis']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '3c28b3c8-a149-594b-bb18-b79161a0cc90';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['anterior superior iliac spine avulsion']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = 'fc1885f4-5e6a-513a-b61c-5081c84baa99';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['anterior inferior iliac spine avulsion']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '45db9986-804d-56a8-b2ae-dc2fed9048ca';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['femoral neck stress injury']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '75f1c814-ea3c-502b-88de-c2362d8ee7b4';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['patellofemoral instability', 'juvenile patellofemoral instability']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '9fbf1502-f994-50b6-bde7-e0b6feb7d3ba';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['pes planus', 'flatfoot', 'flexible flatfoot', 'rigid flatfoot']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '0948b18a-8e6b-5a70-a425-4ed5c6ef1520';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['juvenile hallux valgus']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '55cf0769-c5bb-5938-b4cc-72640d8cb130';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['juvenile hallux rigidus']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = 'fcb9fc93-a48b-5d26-b731-84e82c44da76';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['idiopathic scoliosis', 'juvenile idiopathic scoliosis', 'infantile idiopathic scoliosis']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = 'c96fdb6a-459e-5bf1-8584-bbe542cb74cb';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['scheuermann''s kyphosis', 'scheuermann kyphosis']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = 'bfac05dd-4702-5197-bd3c-31e19c05bce3';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['jia', 'oligoarticular jia', 'polyarticular jia', 'systemic-onset jia', 'systemic jia']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '7d28d073-e995-5f8d-9d23-c146fdbf5ac1';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['juvenile psoriatic arthritis']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '612276ed-02d5-5554-af51-990b6edad8a1';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['juvenile spondyloarthritis', 'juvenile-onset spondyloarthritis']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '65411f3b-488b-5f78-97cd-5bac742fbdf8';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['juvenile dermatomyositis']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = 'e3f55528-6405-5e9b-8add-5d1110fdc21b';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['juvenile osteochondritis dissecans']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '7d9d5ca0-ab75-5ece-97f7-ad2e072a3646';--> statement-breakpoint
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['paediatric elbow dislocation']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '28919163-48cd-5595-8726-2f987e3f5219';--> statement-breakpoint

-- One dysplasia tag, under Hip. Its papers, posts and interests move first; then it retires.
UPDATE community.tags SET synonyms = synonyms || ARRAY(SELECT s FROM unnest(ARRAY['developmental hip dysplasia', 'developmental dysplasia of the hip', 'ddh', 'acetabular dysplasia', 'paediatric hip dysplasia']::text[]) s WHERE s <> ALL (synonyms))
 WHERE id = '5c8342ac-ebf7-5f90-b5bf-f7516795e92d';--> statement-breakpoint
INSERT INTO research.article_tags (article_id, tag_id, confidence, matched_in)
SELECT article_id, '5c8342ac-ebf7-5f90-b5bf-f7516795e92d', confidence, matched_in FROM research.article_tags WHERE tag_id = '07db3349-313f-5da1-a0c7-ac42ca92ca75'
ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM research.article_tags WHERE tag_id = '07db3349-313f-5da1-a0c7-ac42ca92ca75';--> statement-breakpoint
INSERT INTO community.post_tags (post_id, tag_id)
SELECT post_id, '5c8342ac-ebf7-5f90-b5bf-f7516795e92d' FROM community.post_tags WHERE tag_id = '07db3349-313f-5da1-a0c7-ac42ca92ca75'
ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM community.post_tags WHERE tag_id = '07db3349-313f-5da1-a0c7-ac42ca92ca75';--> statement-breakpoint
INSERT INTO community.member_interests (handle_id, tag_id, weight)
SELECT handle_id, '5c8342ac-ebf7-5f90-b5bf-f7516795e92d', weight FROM community.member_interests WHERE tag_id = '07db3349-313f-5da1-a0c7-ac42ca92ca75'
ON CONFLICT DO NOTHING;--> statement-breakpoint
DELETE FROM community.member_interests WHERE tag_id = '07db3349-313f-5da1-a0c7-ac42ca92ca75';--> statement-breakpoint
UPDATE community.tags SET retired_at = now() WHERE id = '07db3349-313f-5da1-a0c7-ac42ca92ca75';--> statement-breakpoint

-- The feed's stored count has to follow (0052).
UPDATE research.articles a SET tag_count = c.n
  FROM (SELECT article_id, count(*)::int AS n FROM research.article_tags GROUP BY 1) c
 WHERE c.article_id = a.id AND a.tag_count <> c.n;
