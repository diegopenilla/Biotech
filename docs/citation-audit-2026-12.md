# Citation audit, December 2026

Every fact source in `content/facts/*.yaml` (289 fact rows, 265 unique sources) was checked with the PubMed tools: the metadata (PMID exists, year, first author, title, DOI↔PMID), retraction and correction notices, and whether the abstract or open-access full text actually states the claim.

## Result

| Grade | Rows |
|---|---|
| supported (claim found in the source, quoted) | 248 |
| plausible (right paper, claim not in the reachable text: no abstract or paywalled) | 16 |
| unverified (URL-only or not indexed in PubMed) | 24 |
| unsupported | 1 (fixed, below) |

- **Retractions:** none.
- **Metadata:** no wrong PMID, DOI, year, first author or title.
- **Corrections published** (errata, not retractions; the citations stand): Madden 1993 (`mhc_peptide_middles`), Hillmen 2021 (`c3_pnh_pegcetacoplan`), Bartlett 2002 (`complex_iii_strobilurins`), Rizzuto 1992 (`aequorin_targeted`), Hardy & Selkoe 2002 (`amyloid_hypothesis`), Kay & Blaustein 2019 (`nak_cell_volume`), Chin & Means 2000 (`calmodulin_sensor`), Corman 2020 (`taq_polymerase_covid_test`), Rose 2017 (`hemoglobin_carbon_monoxide`), Bosch 2009 (`myoglobin_rhabdomyolysis`).

## Changes made

- `rotation_step`: Noji 1997 shows F1 rotating but does not report 120° steps. The source is now Yasuda R et al. (1998) Cell 93:1117 (PMID 9657145): "gamma makes discrete 120 degree steps", each step's work "close to the free energy of hydrolysis of one ATP molecule".
- PMIDs added to DOI-only sources: Wing 1980 (7432492), Watt 2010 (20847295), Jiang 2001 (11320246), Seelert 2000 (10839529), Kim 1974 (4601792). DOI added to Abrahams 1993 (10.1002/j.1460-2075.1993.tb05825.x).
- `atlas_pipeline.sources check` now flags retractions (PubMed `Retracted Publication`, Crossref `updated-by` / `is-retracted-by`) and has `--json` output; `pipeline/tests/test_sources.py` covers it offline.

## Worth a look later

- `antibody_drug_her2_share` cites SEER stat facts, which change with each data release.
- `complex_iii_subunits` (22 chains) rests on the dimer, which Iwata 1998's abstract doesn't state.
- `trna_first_rna_structure`: Kim 1974 and the Klug group (Robertus 1974) published the same year; "first" is shared.
- `dna_new_mutations`: "about 70" is derived (108,778 ÷ 1,548), not stated in the paper.

## Every row

| Fact | Source | Grade | Note |
|---|---|---|---|
| `adrenaline_receptor_airways` | PMID 16387578 | supported | widely distributed in the respiratory tract. Intracellular signaling after beta(2)-adrenoceptor activation is largely affected through cycli |
| `adrenaline_receptor_albuterol` | PMID 29489143 | plausible | PMID 29489143 confirmed via search as the StatPearls 'Albuterol' chapter (book record; metadata tool does not return book chapters, so autho |
| `adrenaline_receptor_beta_blockers` | URL | unverified | Nobel Prize popular-information URL; not checkable with PubMed tools. |
| `adrenaline_receptor_fright` | URL | unverified | Nobel Prize popular-information URL; not checkable with PubMed tools. |
| `adrenaline_receptor_nobel` | URL | unverified | Nobel Prize press-release URL; not checkable with PubMed tools. |
| `aequorin_blue_flash` | PMID 8807862 | supported | The Ca2+-binding photoproteins from jellyfish have the unique ability to emit blue light in the presence of calcium ions but without molecul |
| `aequorin_calcium_assay` | PMID 17802177 | supported | aequorin, isolated from the jellyfish Aequorea ... emits light on addition specifically of Ca(++) or Sr(++), thus providing the basis for a  |
| `aequorin_calcium_probe` | PMID 10830969 | supported | Because it has a high sensitivity to calcium ions and is biologically harmless, aequorin is widely used as a probe to monitor intracellular  |
| `aequorin_coelenterazine` | PMID 10830969 | supported | four helix-loop-helix 'EF-hand' domains, of which three can bind calcium ... a globular molecule containing a hydrophobic core cavity that a |
| `aequorin_egg_calcium` | PMID 322135 | supported | Aequorin-injected medaka eggs show a very low resting glow before they are fertilized ... Upon activation by sperm, the calcium-mediated lig |
| `aequorin_targeted` | PMID 1322496 | supported | The complementary DNA for the Ca2+ sensitive photoprotein aequorin was fused in frame with that encoding a mitochondrial presequence ... rec |
| `amyloid_alzheimer_plaques` | PMID 33986301 | supported | Alzheimer disease (AD) is biologically defined by the presence of β-amyloid-containing plaques and tau-containing neurofibrillary tangles .. |
| `amyloid_app_mutation` | PMID 1671712 | supported | there is a point mutation in the APP gene. This mutation causes an amino-acid substitution (Val----Ile) close to the carboxy terminus of the |
| `amyloid_app_protective` | PMID 22801501 | supported | about two-thirds of which are due to Alzheimer's disease ... A673T ... results in an approximately 40% reduction in the formation of amyloid |
| `amyloid_common_core` | PMID 9356260 | supported | six different ex vivo amyloid fibrils and two synthetic fibril preparations all gave similar high-resolution X-ray fibre diffraction pattern |
| `amyloid_hypothesis` | PMID 12130773 | supported | According to the amyloid hypothesis, accumulation of Abeta in the brain is the primary influence driving AD pathogenesis. The rest of the di |
| `amyloid_lecanemab` | PMID 36449413 | supported | moderately less decline on measures of cognition and function than placebo at 18 months ... amyloid-related imaging abnormalities with edema |
| `amyloid_without_dementia` | PMID 25988462 | supported | The prevalence of amyloid pathology increased from age 50 to 90 years from 10% ... to 44% ... among participants with normal cognition ... s |
| `antibody_asymmetry` | PMID 9048542 | supported | There is no overall symmetry to the antibody, as the Fc is disposed in an entirely oblique manner with respect to the Fabs... 16 degrees dif |
| `antibody_chains` | PMID 9048542 | supported | All segments of the antibody, including the hinge region and carbohydrate component, are visible in electron density maps. |
| `antibody_drug_adjuvant_trial` | PMID 16236738 | supported | (hazard ratio, 0.48; P<0.0001) ... Trastuzumab therapy was associated with a 33 percent reduction in the risk of death (P=0.015). |
| `antibody_drug_her2_share` | URL | unverified | URL-only (SEER stat facts). Figures change with each data release; re-check the page. |
| `antibody_drug_metastatic_trial` | PMID 11248153 | supported | HER2 is overexpressed in 25 to 30 percent of breast cancers, increasing the aggressiveness of the tumor ... longer survival (median survival |
| `antibody_effector_functions` | PMID 29063907 | supported | In addition to binding and directly neutralizing pathogens, antibodies drive the clearance of bacteria, viruses, fungi and parasites via the |
| `antibody_lasting_immunity` | PMID 17989383 | supported | half-lives ranging from an estimated 50 years for varicella-zoster virus to more than 200 years for other viruses such as measles and mumps. |
| `antibody_placental_transfer` | PMID 22235228 | supported | IgG is the only antibody class that significantly crosses the human placenta... provides protection to the infant while his/her humoral resp |
| `antibody_repertoire_size` | PMID 30664748 | supported | The diversity of the naive antibody repertoire in humans is estimated to be at least 10^12 unique antibodies |
| `aquaporin_aqp2_diabetes_insipidus` | PMID 8140421 | supported | Binding of vasopressin to its V2 receptor leads to the insertion of water channels in apical membranes of principal cells in collecting duct |
| `aquaporin_kidney_water` | URL | unverified | Nobel Prize popular-information URL; not checkable with PubMed tools. |
| `aquaporin_nobel` | URL | unverified | Nobel Prize press-release URL; not checkable with PubMed tools. |
| `aquaporin_null_humans` | PMID 7521540 | supported | Three rare individuals ... whose red cells exhibit low osmotic water permeabilities ... none of the three suffers any apparent clinical cons |
| `aquaporin_water_channel` | PMID 1373524 | supported | Water rapidly crosses the plasma membrane of red blood cells (RBCs) and renal tubules through specialized channels ... Oocytes ... injected  |
| `atcase_allosteric_distance` | PMID 22011033 | supported | The ATCase-catalyzed reaction is regulated by nucleotide binding some 60 Å from the active site |
| `atcase_balance` | PMID 22198283 | supported | This enzyme controls the rate of pyrimidine nucleotide biosynthesis by feedback inhibition, and helps to balance the pyrimidine and purine p |
| `atcase_breathing` | PMID 41862478 | supported | ATCase does not simply interconvert between two conformations ... but instead samples a continuum of conformations ... the pyrimidines CTP a |
| `atcase_cooperativity` | PMID 22011033 | supported | Escherichia coli aspartate transcarbamoylase (ATCase) is the textbook example of an enzyme that regulates a metabolic pathway, namely, pyrim |
| `atcase_feedback` | PMID 23953008 | supported | ATCase ... the first enzyme of the pyrimidine biosynthetic pathway, is inhibited by CTP and UTP ... First discovered by Yates and Pardee in  |
| `atcase_pala_structure` | PMID 10651286 | supported | The PALA molecule is completely saturated with interactions ... including two interactions that are contributed from the 80s loop of the adj |
| `atcase_t_and_r` | PMID 3041592 | supported | The T form was determined in the presence of the heterotropic inhibitor cytidine triphosphate, CTP, while the R form was determined in the p |
| `atp_synthase_atp_uses` | PMID 9234964 | supported | Of the 80% of oxygen consumption coupled to ATP synthesis, approximately 25-30% is used by protein synthesis, 19-28% by the Na(+)-K(+)-ATPas |
| `atp_synthase_bedaquiline` | PMID 26601184 | supported | Bedaquiline (BDQ) ... is the first drug in the last 40 years to be approved for the treatment of MDR-TB ... completely covers the c-ring's i |
| `atp_synthase_brain_signalling` | PMID 11598490 | supported | Action potentials and postsynaptic effects of glutamate are predicted to consume much of the energy (47% and 34%, respectively) ... The ener |
| `atp_turnover_per_day` | PMID 16607397 | supported | The turnover of the ATP cycle is impressive; a human uses about its body weight in ATP per day. |
| `b2ar_gs_complex` | PMID 21772288 | supported | agonist-occupied monomeric β2AR and nucleotide-free Gs heterotrimer ... a 14 Å outward movement at the cytoplasmic end of transmembrane segm |
| `bacteriorhodopsin_light_atp` | PMID 4524635 | supported | cells grown under semi-anaerobic conditions convert part of their cell membrane into 'purple membrane' which contains ... bacteriorhodopsin  |
| `bacteriorhodopsin_microbial_rhodopsins` | PMID 14615590 | supported | Microbial-type rhodopsins are found in archaea, prokaryotes, and eukaryotes. ... bacteriorhodopsin, a light-driven proton pump ... ChR2 is a |
| `bacteriorhodopsin_optogenetics_off` | PMID 20054397 | supported | The gene archaerhodopsin-3 (Arch) from Halorubrum sodomense enables near-100% silencing of neurons in the awake brain when virally expressed |
| `bacteriorhodopsin_optogenetics_on` | PMID 16116447 | supported | We adapted ... Channelrhodopsin-2 ... to photostimulate mammalian neurons. We demonstrate reliable, millisecond-timescale control of neurona |
| `bacteriorhodopsin_red_brines` | PMID 32948267 | supported | brines of natural salt lakes with total salt concentrations exceeding 30% are often colored red by dense communities of halophilic microorga |
| `bacteriorhodopsin_retinal` | PMID 17141271 | supported | X-ray diffraction structure of the L state, to 1.53-1.73 A resolutions ... diffraction intensities from the same crystals before and after t |
| `bacteriorhodopsin_seven_helices` | PMID 1161000 | supported | A 7-A resolution map of the purple membrane has been obtained by electron microscopy of tilted, unstained specimens. The protein in the memb |
| `bacteriorhodopsin_trimer` | PMID 10452895 | supported | the light-driven ion pump bacteriorhodopsin ... the proton acceptor Asp85 ... Near Lys216 where the retinal binds ... the proton donor Asp96 |
| `bacteriorhodopsin_visual_pigment` | PMID 4517939 | supported | The purple membrane of Halobacterium halobium contains only one protein, bacteriorhodopsin, which closely resembles the visual pigments of a |
| `beta_globin_gene_frameshift` | PMID 6316272 | supported | homozygous beta zero thalassemia from Calabria, Italy ... The deletion of a single nucleotide (A) at the GAG codon of the beta 6 position re |
| `beta_globin_gene_sickle_letter` | PMID 6310991 | supported | Sickle-cell anemia results from an A leads to T transversion in the second nucleotide of codon 6 of the beta-globin gene ... one mutation (G |
| `beta_globin_gene_three_exons` | PMID 6929492 | supported | peptide fragments coded for by the three exons of the human beta-globin gene ... central exon (amino acid residues 31-104) ... bound heme st |
| `beta_globin_initiator_met_removed` | PMID 3866233 | supported | substitution of methionine for the NH2-terminal valine of the beta-globin chain. In addition, there was complete retention of the initiator  |
| `c3_amplification_loop` | PMID 27782325 | supported | formation of C3b enables the binding of the protease Factor B (FB), and the resulting pro-convertase (i.e. C3bB) is quickly transformed by F |
| `c3_deficiency` | PMID 27782325 | supported | complete deficiency of C3 has been associated with increased susceptibility to bacterial infections in early childhood... renal and lupus-li |
| `c3_pnh_pegcetacoplan` | PMID 33730455 | supported | A total of 35 patients (85%) receiving pegcetacoplan as compared with 6 patients (15%) receiving eculizumab no longer required transfusions. |
| `c3_ready_in_blood` | PMID 27782325 | supported | providing an immediate, forceful response to pathogens even at first encounter, while sparing host cells... (full text) high plasma concentr |
| `c3_thirteen_domains` | PMID 16177781 | supported | component C3 (1,641 residues)... The structures reveal thirteen domains... A double mechanism prevents hydrolysis of the thioester group, es |
| `c_ring_subunits` | DOI 10.1073/pnas.1011099107 | supported | As shown here in the structure of the bovine F(1)-c-ring complex, the c-ring has eight c-subunits. |
| `c_ring_subunits` | DOI 10.1073/pnas.081424898 | supported | the number of c subunits in functional complexes of F(o)F(1) ATP synthase from Escherichia coli can be manipulated, but that the preferred n |
| `c_ring_subunits` | DOI 10.1038/35013148 | plausible | PubMed has no abstract (brief Nature communication, no PMC full text). Title/MeSH (Spinacia oleracea, AFM) match; the c14 ring count is the  |
| `calmodulin_calcium` | PMID 1474585 | supported | The final model consists of 1279 non-hydrogen atoms, including four calcium ions ... Each lobe contains three alpha-helices and two Ca2+ bin |
| `calmodulin_calcium_signals` | PMID 11413485 | supported | control processes as diverse as fertilization, proliferation, development, learning and memory, contraction and secretion |
| `calmodulin_heartbeat_calcium` | PMID 11805843 | supported | It is crucial to the very process that enables the chambers of the heart to contract and relax, a process called excitation-contraction coup |
| `calmodulin_infant_arrhythmia` | PMID 23388215 | supported | 3 heterozygous de novo mutations in either CALM1 or CALM2, 2 of the 3 human genes encoding calmodulin ... Recombinant mutant calmodulins exh |
| `calmodulin_length` | PMID 3145979 | supported | The molecule is shaped somewhat like a dumbbell, with an overall length of 65 A; the two lobes are connected by a seven-turn alpha-helix |
| `calmodulin_sensor` | PMID 10884684 | supported | Calmodulin is the best studied and prototypical example of the E-F-hand family of Ca2+-sensing proteins ... calmodulin-dependent regulation  |
| `calmodulin_smooth_muscle` | PMID 14627618 | supported | Layers of smooth muscle cells line the walls of various organs and tubes in the body ... Contractile activity in smooth muscle is initiated  |
| `calmodulin_three_genes` | PMID 12549824 | supported | In mammals, identical calmodulin (CaM) proteins are encoded by three nonallelic genes ... the multi-gene one protein system occurs among fis |
| `carbonic_anhydrase_altitude` | PMID 23081689 | supported | Acetazolamide at doses of 250 mg, 500 mg, and 750 mg were all effective in preventing acute mountain sickness above 3000 m |
| `carbonic_anhydrase_carbonation_taste` | PMID 19833970 | supported | the sour-sensing cells act as the taste sensors for carbonation, and showed that carbonic anhydrase 4, a glycosylphosphatidylinositol-anchor |
| `carbonic_anhydrase_co2_transport` | PMID 10747205 | supported | CO(2) is transported in three different forms: physically dissolved, as HCO(3)(-), or as carbamate ... Carbonic anhydrase accelerates the hy |
| `carbonic_anhydrase_ii_deficiency` | PMID 6405388 | supported | evidence for the virtual absence of CA II in erythrocytes of patients ... implicating CA II in osteoclast function and bone resorption ... c |
| `carbonic_anhydrase_speed` | PMID 17550224 | supported | These features combine to provide efficient proton-transfer rates as great as 10(6) s(-1) necessary to sustain rapid catalysis. |
| `carbonic_anhydrase_zinc` | PMID 3151019 | supported | The zinc ion is ligated to three histidyl residues and one water molecule in a nearly tetrahedral geometry. |
| `cas9_casgevy_approval` | URL | unverified | URL-only (GOV.UK MHRA press release). Not checkable with PubMed tools. |
| `cas9_casgevy_fetal_hemoglobin` | PMID 33283989 | supported | CRISPR-Cas9 targeting the BCL11A erythroid-specific enhancer ... increases in fetal hemoglobin that were distributed pancellularly, transfus |
| `cas9_complex` | PMID 24529477 | supported | in complex with a 98-nt sgRNA and a 23-nt target DNA ... The negatively-charged sgRNA:target DNA heteroduplex is accommodated in a positivel |
| `cas9_two_nucleases` | PMID 22745249 | supported | the Cas9 HNH nuclease domain cleaves the complementary strand, whereas the Cas9 RuvC-like domain cleaves the noncomplementary strand. The du |
| `cas9_virus_memory` | PMID 17379808 | supported | after viral challenge, bacteria integrated new spacers derived from phage genomic sequences. Removal or addition of particular spacers modif |
| `cftr_delta_f508` | PMID 2570460 | supported | Approximately 70 percent of the mutations in cystic fibrosis patients correspond to a specific deletion of three base pairs, which results i |
| `cftr_f508del_rescue` | PMID 36264792 | supported | The predominant mutation causing cystic fibrosis, a deletion of phenylalanine 508 (Δ508) ... leads to severe defects in CFTR biogenesis and  |
| `cftr_gene_exons` | PMID 1710598 | supported | located on the long arm of human chromosome 7, region q31-q32 ... approximately 250 kb in size ... a total of 27 exons |
| `cftr_ivacaftor` | PMID 22047557 | supported | Effects on pulmonary function were noted by 2 weeks ... 55% less likely to have a pulmonary exacerbation ... through week 48 ... sweat chlor |
| `cftr_mucus_disease` | PMID 34090606 | supported | considered to affect at least 100 000 people worldwide ... transports chloride and bicarbonate, lead to impaired mucus hydration and clearan |
| `cftr_r_helix` | PMID 28340353 | supported | reveals a previously unresolved helix belonging to the R domain docked inside the intracellular vestibule, precluding channel opening ... (A |
| `cftr_triple_therapy` | PMID 31697873 | supported | nearly 90% of patients have at least one copy of the Phe508del CFTR mutation ... a rate of pulmonary exacerbations that was 63% lower ... sw |
| `chaperonin_ecoli_substrates` | PMID 16051146 | supported | Approximately 250 different proteins interact with GroEL ... Obligate GroEL-dependence is limited to only approximately 85 substrates, inclu |
| `chaperonin_folding_cage` | PMID 26422689 | supported | binds non-native substrate protein (SP) via hydrophobic residues ... Binding of the lid-shaped GroES to GroEL displaces the bound protein in |
| `chaperonin_heat_shock` | PMID 20965420 | supported | sudden temperature increases that damage important cellular structures ... the most conserved Hsps are molecular chaperones that prevent the |
| `chaperonin_human_hsp60` | PMID 11898127 | supported | wild-type HSP60 ..., but not HSP60 (V72I), together with the co-chaperonin HSP10 ..., can support growth of Escherichia coli cells in which  |
| `chymotrypsin_activation_cascade` | PMID 37206452 | supported | purified porcine or human enteropeptidase ... resulted in a rapid, dose-dependent activation of trypsinogen followed by the activation of ch |
| `chymotrypsin_pancreatic_enzymes` | PMID 17205399 | supported | A primary function of the pancreas is to produce digestive enzymes that are delivered to the small intestine for the hydrolysis of complex n |
| `chymotrypsin_pancreatitis` | PMID 30776339 | supported | Premature activation of digestive enzymes in the pancreas has been linked to development of pancreatitis for more than a century. ... Active |
| `chymotrypsin_protects_mice` | PMID 30076839 | supported | CTRB1-deficient mice given cerulein had significant increases in intrapancreatic trypsin activity and developed more severe pancreatitis ... |
| `chymotrypsin_serine_proteases` | PMID 19180666 | supported | Over one third of all known proteolytic enzymes are serine proteases. Among these, the trypsins underwent the most predominant genetic expan |
| `chymotrypsin_triad` | PMID 4046030 | supported | There is a strong hydrogen bond between N epsilon 2 (His57) and O gamma (Ser195) in the free enzyme, in line with the published description  |
| `collagen_brittle_bone` | PMID 28820180 | supported | Osteogenesis imperfecta is caused by dominant autosomal mutations in the type I collagen coding genes (COL1A1 and COL1A2) in about 85% of in |
| `collagen_most_abundant` | PMID 19344236 | supported | Collagen is the most abundant protein in animals. ... In humans, collagen comprises one-third of the total protein |
| `collagen_skin_tendon` | PMID 19344236 | supported | accounts for three-quarters of the dry weight of skin ... Fibrils of type I collagen in tendon are up to 1 cm in length |
| `collagen_triple_helix` | PMID 8535783 | supported | The collagen triple helix is a unique protein motif defined by the supercoiling of three polypeptide chains in a polyproline II conformation |
| `collagen_vitamin_c` | PMID 1720597 | supported | Ascorbate is required for hydroxylation of proline residues in procollagen and hydroxyproline stabilizes the collagen triple helical structu |
| `complex_i_core_subunits` | PMID 27509854 | supported | 14 core subunits that house the catalytic machinery (and are conserved from bacteria to humans) |
| `complex_i_deficiency_common` | PMID 26906428 | supported | Complex I deficiency is the most frequently encountered single mitochondrial single enzyme deficiency... pathogenic mutations have been iden |
| `complex_i_lhon` | PMID 3201231 | supported | Leber's hereditary optic neuropathy is a maternally inherited disease resulting in optic nerve degeneration... mutation converted a highly c |
| `complex_i_nadh_role` | PMID 23527692 | supported | In mitochondria, it oxidizes NADH from the tricarboxylic acid cycle and β-oxidation, reduces ubiquinone, and transports protons across the i |
| `complex_i_rotenone` | PMID 11100151 | supported | chronic, systemic inhibition of complex I by the lipophilic pesticide, rotenone, causes highly selective nigrostriatal dopaminergic degenera |
| `complex_i_subunits` | PMID 27509854 | supported | Mammalian complex I contains 45 subunits, comprising 14 core subunits ... and a mammalian-specific cohort of 31 supernumerary subunits. |
| `complex_iii_atovaquone` | PMID 24893593 | supported | potent antimalarial drug that acts by inhibiting the parasite's mitochondrial cytochrome bc1 complex... Mutations in cyt bc1 confer atovaquo |
| `complex_iii_azoxystrobin_site` | PMID 15312779 | supported | Crystal structures of bovine bc(1) in complex with the specific Q(o) site inhibitors azoxystrobin, MOAS, myxothiazol, stigmatellin... |
| `complex_iii_bc1_role` | PMID 14977419 | supported | catalyze the oxidation of ubihydroquinone and the reduction of cytochrome c... operates through a Q-cycle mechanism that couples electron tr |
| `complex_iii_presequence` | PMID 9651245 | supported | The mitochondrial targeting presequence of the "Rieske" protein (subunit 9) is lodged between the two "core" subunits at the matrix side of  |
| `complex_iii_strobilurin_origin` | PMID 29711574 | supported | A fungus that grows on pinecones yields a compound with antifungal activity that has become the natural model... Variation and optimization  |
| `complex_iii_strobilurins` | PMID 12146165 | supported | Strobilurins are one of the most important classes of agricultural fungicide. Their invention was inspired by a group of fungicidally active |
| `complex_iii_subunits` | PMID 9651245 | plausible | 11 subunits per monomer supported; the dimer (22 chains) is not stated in the abstract (paywalled full text). Dimeric bc1 is standard knowle |
| `complex_iv_fe_cub_distance` | PMID 7652554 | supported | The O2 binding site contains heme a3 iron and copper atoms (CuB) with an interatomic distance of 4.5 A |
| `complex_iv_gases` | PMID 18839291 | supported | all readily inhibit oxygen consumption by mitochondrial cytochrome oxidase. This inhibition is responsible for much of their toxicity when t |
| `complex_iv_mitochondrial_oxygen` | PMID 9234964 | supported | approximately 90% of mammalian oxygen consumption in the standard state is mitochondrial, of which approximately 20% is uncoupled by the mit |
| `complex_iv_oxygen_to_water` | PMID 29350917 | supported | found in all mitochondria... catalyzes the respiratory reduction of dioxygen (O2) to water... couples the O2 reduction chemistry to transloc |
| `complex_iv_subunits` | PMID 8638158 | supported | reveals 13 subunits, each different from the other |
| `crispr_nobel_2020` | URL | unverified | URL-only (nobelprize.org); not checkable with PubMed tools. Fact is well-known and correct. |
| `cytochrome_c_apoptosis` | PMID 8689682 | supported | The apoptotic program is initiated by addition of dATP... this protein is cytochrome c... Cells undergoing apoptosis in vivo showed increase |
| `cytochrome_c_knockout_mice` | PMID 10830166 | supported | Murine embryos devoid of cytochrome c die in utero by midgestation, but cell lines... are viable under conditions that compensate for defect |
| `cytochrome_c_two_jobs` | PMID 21296189 | supported | Cytochrome c (Cytc) is essential in mitochondrial electron transport and intrinsic type II apoptosis... followed by its release from the mit |
| `dna_copying_mechanism` | PMID 13054692 | plausible | No abstract/full text accessible in PubMed; the famous sentence ("It has not escaped our notice that the specific pairing we have postulated |
| `dna_first_turn` | DOI 10.1038/287755a0 | supported | We report here the first single-crystal structure analysis of more than a complete turn of right-handed B-DNA, with the self-complementary d |
| `dna_human_genome` | PMID 35357919 | supported | the Telomere-to-Telomere (T2T) Consortium presents a complete 3.055 billion-base pair sequence of a human genome, T2T-CHM13 |
| `dna_mutation_rate` | PMID 22914163 | supported | sequencing the entire genomes of 78 Icelandic parent-offspring trios... the average de novo mutation rate is 1.20 × 10(-8) per nucleotide pe |
| `dna_new_mutations` | PMID 28959963 | supported | we sequence 1,548 Icelanders, their parents... We find 108,778 de novo mutations... mothers increases by 0.37 per year of age... the 1.51 pe |
| `dna_red_cells_no_nucleus` | PMID 21592797 | supported | Enucleation, the process by which the nucleus is extruded by budding off from the erythroblast, is unique to mammals... allows an elevation  |
| `dna_two_strands` | PMID 13054692 | plausible | PubMed has no abstract for this 1953 letter and no PMC full text; the claim (antiparallel chains, 3.4 Å per residue, 10 residues/34 Å per tu |
| `ecorv_dimer` | PMID 7819264 | supported | The crystal structure contains one dimer complex in the asymmetric unit |
| `ecorv_dna_kink` | PMID 8491171 | supported | a kink of approximately 50 degrees is observed at the central TA step with a concomitant compression of the major groove ... all made throug |
| `f1_diameter` | PMID 8491170 | supported | It is an approximately spherical globule 110 A in diameter, on a 40 A stem |
| `gfp_blue_variant` | PMID 7809066 | supported | formation of the final fluorophore requires molecular oxygen ... implying that the oxidation does not require enzymes or cofactors. ... The  |
| `gfp_brainbow` | PMID 17972876 | supported | a stochastic choice of expression between three or more fluorescent proteins ... we reconstructed hundreds of neighbouring axons ... in one  |
| `gfp_chromophore` | PMID 8703075 | supported | The chromophore, resulting from the spontaneous cyclization and oxidation of the sequence -Ser65 (or Thr65)-Tyr66-Gly67-, requires the nativ |
| `gfp_gene_cdna` | PMID 1347277 | supported | The gfp10 cDNA encodes a 238-aa-residue polypeptide ... The gfp gene encoded by the lambda GFP2 genomic clone is comprised of at least three |
| `gfp_jellyfish_light` | PMID 20169618 | supported | Aequorea victoria, emits a greenish light (lambda(max) = 508 nm) when stimulated electrically or mechanically. The light comes from photocyt |
| `gfp_marker` | PMID 8303295 | supported | A complementary DNA for the Aequorea victoria green fluorescent protein (GFP) produces a fluorescent product when expressed in prokaryotic ( |
| `gfp_nobel` | URL | unverified | URL-only (NobelPrize.org); fact is well established but not checkable with PubMed tools. |
| `glnrs_crystals_work` | PMID 8364025 | supported | Catalytic competence of the crystalline enzyme is directly shown by its ability to hydrolyze ATP and release pyrophosphate when crystals of  |
| `gpcr_drugs` | PMID 29075003 | supported | 475 drugs (~34% of all drugs approved by the US Food and Drug Administration (FDA)) act at 108 unique GPCRs |
| `groe_essential` | PMID 2563997 | supported | known to be required for growth at high temperature (42 degrees C) and are members of the heat shock regulon ... both groE gene products wer |
| `groel_two_rings` | PMID 9285585 | supported | nucleotides bound only to one of the seven-subunit rings (the cis ring) ... rings of subunits stacked back to back |
| `hela_cell_diameter` | URL | unverified | URL-only BioNumbers entry; BNID value not checkable with available tools. The cited BioNumbers database paper exists: Milo R et al. 2010 NAR |
| `hemocyanin_arthropod_origin` | PMID 11158377 | supported | evidence against a discernible relationship of the arthropod hemocyanin superfamily and molluscan hemocyanins ... the phenoloxidase probably |
| `hemocyanin_copper_site` | PMID 8518732 | supported | the unexpectedly large distance of 4.6 A between both copper ions in the oxygen-binding site. Each copper has approximate trigonal planar co |
| `hemocyanin_free_in_blood` | PMID 21672868 | supported | They are blue-pigmented oxygen carriers, occurring freely dissolved in the hemolymph of many arthropods and molluscs ... hemocyanins from sp |
| `hemocyanin_gills` | DOI 10.3389/fmars.2018.00185 | unverified | Front Mar Sci 2018 paper not indexed in PubMed/PMC (DOI conversion returned no PMID; author searches empty). Cannot read text with available |
| `hemocyanin_lal_test` | DOI 10.3389/fmars.2018.00185 | unverified | Same source as hemocyanin_gills; not in PubMed. Claim (LAL from amebocytes, endotoxin testing, bleeding mortality) is the paper's main topic |
| `hemocyanin_octopus` | PMID 9614947 | supported | the hemocyanin from the mollusc and that from the arthropod have distinct tertiary folds ... a comparison of Octopus and horseshoe crab hemo |
| `hemocyanin_oldest_horseshoe_crab` | DOI 10.1111/j.1475-4983.2007.00746.x | unverified | Palaeontology paper not indexed in PubMed (no PMID found by DOI conversion or author/title search); cannot verify the ~445 Ma figure with av |
| `hemocyanin_oxygen` | PMID 7984626 | supported | Molecular oxygen is bound to a dinuclear copper center in the protein's second domain, symmetrically between and equidistant from the two co |
| `hemoglobin_anaemia` | PMID 24297872 | supported | Global anemia prevalence in 2010 was 32.9% ... Iron-deficiency anemia was the top cause globally |
| `hemoglobin_carbon_monoxide` | PMID 27753502 | plausible | Review of CO poisoning; abstract covers sources (fire-related exposures) but not the ~250x affinity or R-state/left-shift mechanism; PMC ful |
| `hemoglobin_fetal_switch` | PMID 23209159 | supported | clinical induction of HbF production holds tremendous promise to ameliorate the clinical symptoms of sickle cell disease (SCD) and β-thalass |
| `hemoglobin_hemes` | PMID 6726807 | plausible | Abstract is about haem geometry at alpha and beta haems; α2β2 with four hemes is standard and certainly in the paper, but not stated verbati |
| `hemoglobin_oxygen_transport` | PMID 32189307 | supported | hemoglobin (Hb) primary physiological function of oxygen binding and transport ... the ensemble of tense and relaxed Hb states |
| `herceptin_fab_her2` | PMID 12610629 | supported | human HER2 complexed with the Herceptin antigen-binding fragment (Fab) at 2.5 A ... Herceptin binds to the juxtamembrane region of HER2. |
| `hexokinase_brain_glucose` | PMID 23968694 | supported | In humans, the brain accounts for ~2% of the body weight, but it consumes ~20% of glucose-derived energy making it the main consumer of gluc |
| `hexokinase_brain_pacemaker` | PMID 9493266 | supported | Hexokinase I is the pacemaker of glycolysis in brain tissue. ... relieve potent inhibition by the product, glucose-6-phosphate (Gluc-6-P). |
| `hexokinase_deficiency` | PMID 12393545 | supported | Hexokinase deficiency is a rare autosomal recessive disease with a clinical phenotype of severe hemolysis. |
| `hexokinase_fdg_pet` | PMID 9639291 | supported | The tumoral uptake of fluorine-18-deoxyglucose (FDG) is based upon enhanced glycolysis. Following injection, FDG is phosphorylated and trapp |
| `hexokinase_first_step` | PMID 12756287 | supported | The first step in metabolism of glucose (Glc) is usually phosphorylation, catalyzed by hexokinase. However, the Glc-6-P produced can then en |
| `hexokinase_glucose_sites` | PMID 9493266 | supported | Each domain binds single glucose and Gluc-6-P molecules in proximity to each other. |
| `hexokinase_glucose_trap` | PMID 23968694 | supported | Intracellular glucose is phosphorylated by hexokinase I (HKI, Glossary) to form Glc-6-P, thereby trapping the molecule in the cell, and thus |
| `hexokinase_induced_fit` | PMID 283394 | supported | one lobe of the molecule is rotated by 12 degrees relative to the other lobe, resulting in movements of as much as 8 A in the polypeptide ba |
| `hexokinase_red_cell_gene` | PMID 19608687 | supported | Red blood cell-specific hexokinase is transcribed from HK1 by use of an erythroid-specific promoter. ... a novel missense mutation in exon 3 |
| `hexokinase_red_cell_glycolysis` | PMID 16051738 | supported | The red blood cell depends solely on the anaerobic conversion of glucose by the Embden-Meyerhof pathway for the generation and storage of hi |
| `hiv_protease_combination_therapy` | PMID 9516219 | supported | data on 1255 patients ... nine clinics ... Mortality ... declined from 29.4 per 100 person-years in the first quarter of 1995 to 8.8 per 100 |
| `hiv_protease_cyclic_urea` | PMID 8278812 | supported | A fundamental feature of these inhibitors is the cyclic urea carbonyl oxygen that mimics the hydrogen-bonding features of a key structural w |
| `hiv_protease_dimer` | PMID 2548279 | supported | This structure, in which all 99 amino acids were located ... The interface between the identical subunits forming the active protease dimer |
| `hiv_protease_essential` | PMID 3290901 | supported | Substitution of aspartic acid residue 25 (Asp-25) ... with an asparagine residue ... eliminated detectable in vitro proteolytic activity ... |
| `hiv_protease_structure_design` | PMID 9646869 | supported | Four drugs are already approved ... crystallography, NMR, computational studies, and advanced chemical synthesis ... drug-induced mutations  |
| `human_hair_diameter` | URL | unverified | URL-only source (Physics Factbook); cannot be checked with PubMed tools. |
| `human_kinome` | PMID 12471243 | supported | We identify 518 putative protein kinase genes |
| `kcsa_conduction_time` | PMID 11689935 | supported | The K+ selectivity filter catalyses the dehydration, transfer and rehydration of a K+ ion in about ten nanoseconds ... nearly diffusion-limi |
| `kcsa_four_subunits` | PMID 9525859 | supported | four identical subunits create an inverted teepee, or cone, cradling the selectivity filter of the pore in its outer end. The narrow selecti |
| `kcsa_herg_drugs` | PMID 11005845 | supported | Acquired LQT is far more common and is most often caused by block of cardiac HERG K(+) channels by commonly used medications ... a major hur |
| `kcsa_herg_long_qt` | PMID 7889573 | supported | long QT syndrome (LQT), an inherited disorder causing sudden death ... HERG mutations in six LQT families ... HERG is strongly expressed in  |
| `kcsa_k_not_na` | PMID 9525859 | supported | sequence similarity to all known K+ channels, particularly in the pore region ... held open by structural constraints to coordinate K+ ions  |
| `kcsa_mimics_water` | PMID 11689936 | supported | Carbonyl oxygen atoms within the selectivity filter form a very similar square antiprism around each K+ binding site, as if to mimic the wat |
| `kcsa_nerve_signals` | URL | unverified | Nobel Prize popular-information URL; not checkable with PubMed tools. |
| `kcsa_nobel` | URL | unverified | Nobel Prize press-release URL; not checkable with PubMed tools. |
| `limulus_hemocyanin_giant` | PMID 17207812 | supported | among the largest respiratory proteins found in nature (3.5 MDa) and exhibits a highly cooperative oxygen binding. Its 48 subunits are arran |
| `luciferase_courtship` | PMID 17877452 | supported | evolution of courtship signal diversity ... evidence from Photinus fireflies that females choose their mates on the basis of male flash sign |
| `luciferase_food_hygiene` | PMID 29611732 | supported | ATP is the universal energy molecule found in animals, plants, and microorganisms. ATP rapid hygiene monitoring tests have been employed in  |
| `luciferase_glowing_plants` | PMID 17758108 | supported | used as a reporter of gene expression by light production in transfected plant cells and transgenic plants ... in whole transgenic plants 'w |
| `luciferase_hospital_hygiene` | PMID 24231159 | supported | Tests for detecting the presence of adenosine triphosphate (ATP) as a proxy of microbial contamination are increasing in popularity ... a qu |
| `luciferase_intermediate` | PMID 16541080 | supported | uses luciferin, Mg-ATP and molecular oxygen to yield an electronically excited oxyluciferin ... a single amino acid substitution in lucifera |
| `luciferase_quantum_yield` | DOI 10.1038/nphoton.2007.251 | unverified | Nature Photonics is not indexed in PubMed; DOI has no PMID and title search returns nothing, so neither metadata nor the 41% value could be  |
| `luciferase_reporter` | PMID 3821727 | supported | introduced into monkey (CV-1) cells in which enzymatically active firefly luciferase was transiently expressed ... Assaying the expression o |
| `lysozyme_amyloidosis` | PMID 8464497 | supported | Affected individuals are heterozygous for point mutations in the lysozyme gene ... threonine for isoleucine at position 56 ... histidine for |
| `lysozyme_body_defence` | PMID 28934357 | supported | Lysozyme is a cornerstone of innate immunity. The canonical mechanism for bacterial killing by lysozyme occurs through the hydrolysis of cel |
| `lysozyme_first_enzyme_structure` | PMID 5891407 | plausible | Abstract not available in PubMed; the classic 1965 paper is the 2 Å lysozyme structure. 'First enzyme structure' is a historical claim not s |
| `lysozyme_fleming_discovery` | DOI 10.1098/rspb.1922.0023 | unverified | DOI-only (Proc R Soc Lond B 1922, rspb.1922.0023); not indexed in PubMed, no PMID found; cannot be checked with available tools. DOI/title/y |
| `lysozyme_fleming_penicillin` | URL | plausible | URL PMC2048009 exists with matching title 'On the Antibacterial Action of Cultures of a Penicillium, with Special Reference to their Use in  |
| `lysozyme_gene_exons` | PMID 6934509 | supported | Exon 2 codes for amino acids 28-82, which include the catalytically active residues ... Exon 3 codes for amino acids 82-108, which give addi |
| `lysozyme_staph_resistance` | PMID 15661003 | supported | The corresponding oatA deletion mutant had an increased sensitivity to lysozyme ... muramic acid of peptidoglycan of the wild-type strain wa |
| `mhc_hla_variants` | PMID 31667505 | supported | currently contains over 25 000 allele sequence for 45 genes... This region is the most polymorphic region of the human genome... critical fo |
| `mhc_missing_self` | PMID 3951539 | supported | murine lymphoma cells selected for loss of H-2 expression are less malignant... the rejection of such cells is non-adaptive... we suggest th |
| `mhc_peptide_middles` | PMID 7694806 | supported | While the peptide termini and their second and C-terminal anchor side chains are bound similarly in all five cases, the main chain and side  |
| `mhc_shows_inside` | PMID 33767702 | supported | This allows CD8 T cells to identify pathological cells that are synthesizing abnormal proteins, such as cancers that are expressing mutated  |
| `mhc_viral_evasion` | PMID 19498380 | supported | The cell surface display of peptides by MHC class I molecules to lymphocytes provides the host with an important surveillance mechanism to p |
| `myoglobin_diving_mammals` | PMID 10936758 | supported | myoglobin content is a key oxygen store in the muscle as it is many times higher in marine mammals than terrestrial mammals ... Myoglobin co |
| `myoglobin_first_structure` | PMID 13517261 | plausible | No abstract in PubMed. The paper is the 1958 low-resolution myoglobin model; 'first protein structure' is historical consensus rather than a |
| `myoglobin_heme` | PMID 7463482 | plausible | No abstract in PubMed; paywalled. Oxymyoglobin structure paper on topic; one chain/one heme/one O2 is standard. |
| `myoglobin_knockout_mice` | PMID 9804424 | supported | mice without myoglobin ... are fertile and exhibit normal exercise capacity ... Heart and soleus muscles from these animals are depigmented  |
| `myoglobin_meat_colour` | PMID 23190143 | supported | Myoglobin is the sarcoplasmic heme protein primarily responsible for the meat color |
| `myoglobin_muscle_oxygen` | PMID 12756283 | supported | The heart and those striated muscles that contract for long periods ... myoglobin, a mobile carrier of oxygen ... augments the flow of oxyge |
| `myoglobin_rhabdomyolysis` | PMID 19571284 | plausible | NEJM review; no abstract in PubMed. Topic (rhabdomyolysis -> myoglobin release -> AKI) is exactly the review's subject. Correction published |
| `myoglobin_sperm_whale_dives` | PMID 16689963 | supported | The maximum depth of dive averaged by individual ... was 985 m (SD = 124.3), 644 m (123.4) and 827 m (60.3) ... An average dive cycle consis |
| `nak_cell_volume` | PMID 30782603 | supported | the osmotic influx of water, driven by the presence of impermeant intracellular ions ... impending osmotic catastrophe-the 'pump-leak mechan |
| `nak_digitalis` | PMID 28634454 | supported | Cardiotonic steroids like digitalis from the foxglove plant have been used to treat heart conditions for centuries. They are recommended for |
| `nak_digoxin_binding` | PMID 25624492 | supported | Cardiotonic steroids (CTSs) are specific and potent inhibitors of the Na(+),K(+)-ATPase ... CTSs block the extracellular cation exchange pat |
| `nak_gradients` | PMID 28634454 | supported | sodium and potassium gradients in animal cells are used to facilitate secondary transport of molecules (sugars, neurotransmitters, amino aci |
| `nak_occluded_ions` | PMID 18075585 | supported | exchanging three sodium ions for two potassium ions ... during each cycle of ATP hydrolysis ... with two rubidium ions bound (as potassium c |
| `nak_pump_atp_share` | PMID 9234964 | supported | Of the 80% of oxygen consumption coupled to ATP synthesis ... 19-28% by the Na(+)-K(+)-ATPase |
| `nak_subunits` | PMID 18075585 | supported | The beta- and gamma-subunits specific to the Na+,K+-ATPase are associated with transmembrane helices alphaM7/alphaM10 and alphaM9, respectiv |
| `nucleosome_chromatin_obstacle` | PMID 17320508 | supported | Chromatin structure imposes significant obstacles on all aspects of transcription that are mediated by RNA polymerase II... histone modifica |
| `nucleosome_histone_code` | PMID 11498575 | supported | posttranslational modifications that largely impinge on histone amino termini, thereby regulating access to the underlying DNA... dictate dy |
| `nucleosome_histones` | PMID 9305837 | supported | shows in atomic detail how the histone protein octamer is assembled and how 146 base pairs of DNA are organized into a superhelix around it. |
| `nucleosome_repeating_unit` | PMID 4825889 | supported | Title: "Chromatin structure: a repeating unit of histones and DNA." |
| `nucleosome_two_metres` | PMID 28610839 | supported | efficient compaction of the nearly 2-meter-long human genome into a roughly 10-micron-diameter cell nucleus... must be dynamically displaced |
| `nucleosome_vorinostat` | PMID 17962618 | supported | On October 6, 2006, the U.S. Food and Drug Administration granted regular approval to vorinostat..., a histone deacetylase inhibitor, for th |
| `pcr_with_taq` | PMID 2448875 | supported | greatly simplifies the procedure and, by enabling the amplification reaction to be performed at higher temperatures, significantly improves  |
| `pka_two_metals` | PMID 15299527 | supported | the crystals ... were soaked in Mn(2+). Two Mn(2+) ions were identified ... One Mn(2+) ion bridges the gamma- and beta-phosphates and intera |
| `polymerase_ii_bovine_human` | PMID 26789250 | supported | We use bovine Pol II, which is identical to the human enzyme except for seven amino-acid residues. |
| `protein_kinase_a_adrenaline_liver` | URL | unverified | Nobel Prize 1971 press-release URL; not checkable with PubMed tools. |
| `protein_kinase_a_cushing` | PMID 24571724 | supported | PRKACA somatic mutations were identified in 22 of 59 unilateral adenomas (37%) from patients with overt Cushing's syndrome ... impaired inhi |
| `protein_kinase_a_glycogen` | PMID 26687711 | supported | activation of phosphorylase kinase was catalyzed by another enzyme that was dependent on ... cAMP ... purified the kinase in 1968 ... Fische |
| `protein_signals_nobel` | URL | unverified | URL-only (nobelprize.org). Fact is well-known and correct. |
| `ras_cancer_frequency` | PMID 32209560 | supported | we cross-referenced the data in all major publicly accessible cancer mutation databases ... approximately 19% of patients with cancer harbor |
| `ras_g12c_pocket` | PMID 24256730 | supported | its picomolar affinity for GTP/GDP and the absence of known allosteric regulatory sites ... irreversibly bind to ... K-Ras(G12C) ... do not  |
| `ras_g12v_bladder` | PMID 7133135 | supported | a single point mutation of guanosine into thymidine ... valine instead of glycine as the twelfth amino acid residue ... a single amino acid  |
| `ras_gppnhp` | PMID 2196171 | supported | The crystal structure of the H-ras oncogene protein p21 complexed to the slowly hydrolysing GTP analogue GppNp has been determined at 1.35 A |
| `ras_sotorasib_trial` | PMID 34096690 | supported | administered orally at a dose of 960 mg once daily ... 124 patients had measurable disease ... An objective response was observed in 46 pati |
| `ras_stuck_on` | PMID 28666118 | supported | RAS proteins are binary switches, cycling between ON and OFF states ... in RAS-related diseases, such as cancer ... mutations in the RAS gen |
| `restriction_enzyme_defence` | PMID 23471617 | supported | Restriction-modification (R-M) systems are ubiquitous and are often considered primitive immune systems in bacteria ... Emerging studies ind |
| `restriction_enzyme_first_recombinant` | PMID 4594039 | supported | in vitro joining of restriction endonuclease-generated fragments of separate plasmids ... inserted into Escherichia coli by transformation a |
| `restriction_enzyme_history` | PMID 24141096 | supported | 'host-controlled variation in bacterial viruses' ... restricting or enlarging their host range ... heralded the discovery of the endonucleas |
| `restriction_enzyme_human_insulin` | PMID 6337396 | supported | Human insulin produced by recombinant DNA technology is the first commercial health care product derived from this technology. |
| `restriction_enzyme_insulin_in_bacteria` | PMID 85300 | supported | Synthetic genes for human insulin A and B chains were cloned separately in plasmid pBR322 ... These products were mixed, reduced, and reoxid |
| `restriction_enzyme_nobel_1978` | URL | unverified | URL-only (nobelprize.org). Fact is well-known and correct. |
| `ribosome_antibiotic_target` | PMID 24336183 | supported | The ribosome is one of the main antibiotic targets in the bacterial cell... naturally produced antibiotics and their semi-synthetic derivati |
| `ribosome_decoding` | PMID 11014183 | supported | It discriminates against aminoacyl transfer RNAs that do not match the codon of messenger RNA... decoding. Also, it works with the 50S subun |
| `ribosome_makes_proteins` | PMID 32924932 | supported | (eLife digest) Inside cells, proteins are produced by complex molecular machines called ribosomes. / (abstract) E. coli 70S ribosome with a  |
| `ribosome_nobel_2009` | URL | unverified | URL-only source; not checkable with PubMed tools. Fact is well established. |
| `ribosome_paromomycin` | PMID 32924932 | supported | (eLife digest) paromomycin, an antibiotic used to treat parasitic infections, is positioned in the ribosome. The antibiotic interacts with a |
| `ribosome_waters_ions` | PMID 32924932 | supported | (eLife digest) the new ribosome structure reveals thousands of water molecules and metal ions that help keep the ribosome together |
| `rna_polymerase_ii_amanitin` | PMID 4918258 | supported | alpha-Amanitin, a toxic substance from the mushroom Amanita phalloides, is a potent inhibitor of DNA-dependent RNA polymerase II ... from se |
| `rna_polymerase_ii_amanitin_structure` | PMID 11805306 | supported | The structure of RNA polymerase II in a complex with the inhibitor alpha-amanitin has been determined by x-ray crystallography. The structur |
| `rna_polymerase_ii_death_cap` | PMID 26375431 | supported | being involved in the majority of human fatal cases of mushroom poisoning worldwide... α-amanitin inhibits RNA polymerase II, causing protei |
| `rna_polymerase_ii_mrna` | PMID 26789250 | supported | RNA polymerase (Pol) II produces messenger RNA during transcription of protein-coding genes in all eukaryotic cells. |
| `rna_polymerase_ii_nobel_2006` | URL | unverified | URL-only source; not checkable with PubMed tools. Fact is well established. |
| `rotation_rate` | PMID 11309608 | supported | rotation at full speed ( approximately 130 revolutions per second at saturating ATP) |
| `rotation_step` | PMID 9657145 (was DOI 10.1038/386299a0) | supported after fix | "gamma makes discrete 120 degree steps" (Yasuda 1998, replacing Noji 1997, which does not report steps) |
| `sickle_cell_disease_burden` | PMID 29542687 | supported | caused by mutations in HBB ... between 300,000 and 400,000 neonates globally each year, the majority in sub-Saharan Africa ... erythrocytes  |
| `sickle_cell_gene_editing` | PMID 38661449 | supported | Of the 30 patients who had sufficient follow-up to be evaluated, 29 (97%; 95% CI, 83 to 100) were free from vaso-occlusive crises for at lea |
| `sickle_cell_malaria_map` | PMID 21045822 | supported | We find geographical support for the malaria hypothesis globally; the relationship is relatively strong in Africa but cannot be resolved in  |
| `sickle_cell_one_amino_acid` | PMID 13464827 | plausible | No abstract in PubMed; paywalled. Title ('the chemical difference between normal and sickle cell haemoglobin') matches; the 'first time' fra |
| `sickle_cell_trait_malaria` | PMID 15942909 | supported | 50% protective against mild clinical malaria, 75% protective against admission to the hospital for malaria, and almost 90% protective agains |
| `sickle_glu6val` | PMID 9325099 | supported | deoxyhemoglobin S (beta Glu6-->Val) ... a double strand of hemoglobin tetramers ... the fundamental building block of the intracellular sick |
| `taq_one_chain` | PMID 7637814 | supported | Like pol I, Taq polymerase has a domain at its amino terminus (residues 1-290) that has 5' nuclease activity and a domain at its carboxy ter |
| `taq_optimum_temperature` | PMID 8432 | supported | A stable deoxyribonucleic acid (DNA) polymerase (EC 2.7.7.7) with a temperature optimum of 80 degrees C has been purified from the extreme t |
| `taq_polymerase_covid_test` | PMID 31992387 | supported | virus isolates are unavailable ... its design relying on close genetic relatedness of 2019-nCoV with SARS coronavirus, making use of synthet |
| `taq_polymerase_pcr_nobel` | URL | unverified | URL-only (nobelprize.org). Fact is well-known and correct. |
| `taq_polymerase_pol_i` | PMID 7637814 | supported | homologous to Escherichia coli DNA polymerase I ... The first view of the 5' nuclease domain, responsible for excising the Okazaki RNA in la |
| `tcr_engineered_therapy` | PMID 38554725 | supported | Overall response rate was ... 39% (17 of 44; 24-55) for patients with synovial sarcoma |
| `tcr_killer_t_cells` | PMID 28499492 | supported | Cytotoxic T lymphocytes (CTLs) are critical in the elimination of infected or malignant cells |
| `tcr_reads_peptide_mhc` | PMID 25493333 | supported | Investigators have determined over thirty unique TCR-peptide-MHC-I complex structures... These investigations have shown a broad consensus i |
| `tcr_repertoire_size` | PMID 25157137 | supported | minimal estimates of 100 million unique TCRB sequences in naïve CD4 and CD8 T-cell repertoires of young adults... generated in the first two |
| `tcr_same_diagonal` | PMID 9586631 | supported | Although different from the A6 TCR, previously studied, in 16 of the 17 residues that contact HLA-A2/Tax, the B7 TCR binds in a similar diag |
| `thermus_hot_springs` | PMID 5781580 | supported | Strains of T. aquaticus have been isolated from a variety of thermal springs in Yellowstone National Park and from a thermal spring in Calif |
| `trastuzumab_humanized` | PMID 1350088 | supported | A "humanized" antibody, humAb4D5-1, containing only the antigen binding loops from mumAb4D5 and human variable region framework residues plu |
| `trna_adapter` | PMID 13538965 | plausible | No abstract in PubMed (1958 JBC, no PMC full text via tool). Title 'A soluble ribonucleic acid intermediate in protein synthesis' matches th |
| `trna_first_rna_structure` | DOI 10.1126/science.185.4149.435 | plausible | Abstract confirms the full 3D atomic model; it does not itself say 'first RNA' or 'L-shaped'. Note: the Klug group's structure (Robertus et  |
| `trna_melas` | PMID 2102678 | supported | an A-to-G transition mutation at nucleotide pair 3,243 in the dihydrouridine loop of mitochondrial tRNA(Leu)(UUR) ... present in 26 out of 3 |
| `trna_synthetase_matching` | PMID 10966471 | supported | The function of aminoacyl-tRNA synthesis is to precisely match amino acids with tRNAs containing the corresponding anticodon. This is primar |
| `trna_synthetase_mupirocin` | PMID 30551435 | supported | inhibits protein synthesis through binding to bacterial isoleucyl-tRNA synthetase. MUP is often prescribed to prevent skin and soft tissue i |
| `trna_synthetase_proofreading` | PMID 5324173 | supported | Title: 'Transfer ribonucleic acid-induced hydrolysis of valyladenylate bound to isoleucyl ribonucleic acid synthetase.' |
| `trna_synthetase_ribosome_trusts` | PMID 13878159 | plausible | No abstract in PubMed; PMC (PMC220908) has scanned page images only, no text. This is the classic Cys-tRNA(Cys) -> Ala-tRNA(Cys) (Raney nick |
| `trna_synthetase_sticky_mice` | PMID 16906134 | supported | the mouse sticky mutation, which causes cerebellar Purkinje cell loss and ataxia, is a missense mutation in the editing domain of the alanyl |
| `trna_wobble` | PMID 17187822 | supported | 20 amino acids are encoded by 61 triplet codes. In 1966, Francis Crick hypothesized that the cell's limited number of tRNAs decoded the geno |
