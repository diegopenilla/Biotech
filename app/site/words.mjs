// The words of the site's static pages (privacy notice, licences and credits, Impressum, and the 404 page for an
// address that has none), in every live language.
// One source: site/site.mjs renders them into dist/ at build time, and scripts/check-site.mjs checks the result.
// The names of the three pages (the links in the app and in every page's footer) live in the app's catalogs
// (legal.privacy, legal.licenses, legal.impressum), so the app and the pages always call them the same thing.
//
// Inline markup in the texts: [label](url) is a link, [label](@page) a link to another of these pages in the same
// language, `code` is code, and {structures} / {packages} are counted at build time.
//
// Claude writes and reviews the translations (as for the rest of the app). Keep every statement true: the privacy
// notice describes what the app really does (src/state/progress.ts, public/_headers, e2e/privacy.spec.ts). A new
// third party, a new storage key, a cookie or a change to what the page counter sends (src/state/count.ts) must be
// written here before it ships.

/** Who runs the site: the controller under the GDPR and the provider under § 18 MStV. */
export const OPERATOR = { name: "Diego Penilla", email: "hello@zoomarium.com" };

/**
 * The legal notice German law asks of a site run from Germany (§ 18 MStV): a name and an address where post and
 * official letters reach the operator. The Impressum is linked from the app and every page, and kept out of search
 * engines (noindex, no sitemap entry), since the address is a home address.
 */
export const IMPRESSUM = { name: "Diego Penilla", street: "Stephanstraße 14", postcode: "10559", city: "Berlin", country: "Deutschland" };

/** @typedef {{ h: string, p: string[] }} Section */

export const WORDS = {
  en: {
    back: "Back to the atlas",
    language: "Language",
    // Shown above a page's text when the browser runs no script (site/site.mjs appPages).
    textOnly: "This is the page as text. The 3D model and the lesson need JavaScript.",
    privacy: {
      title: "Privacy",
      description: "What Zoomarium keeps and what it does not: no accounts, no cookies, no tracking. Your progress stays in your own browser.",
      intro: "Zoomarium is a free atlas of the structures of life, made for every age, children included. It is built so that there is nothing about you to collect.",
      sections: [
        { h: "In short", p: [
          "No accounts, no ads, no cookies and no tracking. We count how often each page is opened, and nothing more (see “What we count”). Nothing you do here is tracked, profiled or sold.",
          "Every page, picture and 3D model comes from this website itself. While you use Zoomarium your browser contacts no other company or site, and the site’s security policy (its Content-Security-Policy) tells the browser to refuse anything else.",
        ] },
        { h: "What stays on your device", p: [
          "Your progress (the parts you found, your answers, your review cards, a second language for part names, and where you left off) is kept in your own browser’s local storage, under the name `codex:v2`. If that record is ever damaged, a copy is kept beside it as `codex:v2:corrupt`, so that nothing is lost. It never leaves your device, and clearing this site’s data in your browser removes it.",
          "Add `?persist=0` to a page’s address and nothing is stored at all.",
          "What you write in an “In your own words” box stays on the screen and is never saved. A completion code holds no name, only what you did, and goes only where you show it. “Save progress to a file” writes a file on your device and nowhere else.",
        ] },
        { h: "What we count", p: [
          "To learn which pages are read, each page you open sends one short message to this website itself, not to any other company: the address of that page, without anything after a “?”, and, for the first page of a visit, the name of the site that linked to it (such as google.com) if your browser passes it on. The site adds 1 to that day’s count for that page and keeps nothing else: no IP address, no browser details, no identifier and no cookie. The counts cannot be traced back to you, or linked to each other.",
          "If your browser sends Global Privacy Control or “Do Not Track”, nothing is sent.",
        ] },
        { h: "Hosting", p: [
          "The site is hosted by Cloudflare. Like any web host, Cloudflare receives your IP address and the address of the page you ask for, to deliver it and to keep attacks out. We keep no logs of our own. Cloudflare, Inc. is based in the United States and certified under the EU–U.S. Data Privacy Framework.",
        ] },
        { h: "Links to other sites", p: [
          "The numbered sources on each page link to journals, databases and other sites, which open under their own privacy policies. Your browser sends them no referrer: they are not told which page you came from.",
        ] },
        { h: "Your rights", p: [
          "Under the GDPR, delivering the site securely, and counting which pages are read so that we can improve them, are our legitimate interests (Art. 6(1)(f)). You may ask what data about you exists, have it corrected or erased, and complain to a data protection authority.",
        ] },
        { h: "Who is responsible", p: [
          "Diego Penilla, Berlin (postal address in the [legal notice](@impressum)). Questions and requests: [hello@zoomarium.com](mailto:hello@zoomarium.com).",
        ] },
      ],
    },
    licenses: {
      title: "Licences and credits",
      description: "Where Zoomarium’s structures, facts, typefaces and software come from, and the licences they are shared under.",
      intro: "Zoomarium is built from open science data and open-source software. This page credits them and names their terms.",
      sections: [
        { h: "Structures", p: [
          "Every 3D model and drawing is built from atomic coordinates in the [Protein Data Bank](https://www.wwpdb.org), the archive kept by the wwPDB and served by [RCSB PDB](https://www.rcsb.org). PDB data is free of all copyright restrictions ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)). Each page names its structure as source 1, with the paper that described it and its DOI. All {structures} structures are listed in [licenses.txt](/licenses.txt).",
        ] },
        { h: "Gene sequences", p: [
          "Where a page reads a gene, its coding DNA comes from a record of the International Nucleotide Sequence Database Collaboration ([INSDC](https://www.insdc.org)), fetched from the [European Nucleotide Archive](https://www.ebi.ac.uk/ena). INSDC records carry no use restrictions or licensing requirements; credit is given by citing the record, so the gene reader names its accession and links to it. The records are listed in [licenses.txt](/licenses.txt).",
        ] },
        { h: "Facts and figures", p: [
          "Every number and claim on a page cites its published source in the numbered list at the bottom of that page: research papers, reference works such as BioNumbers and the NCBI Bookshelf, and official sites. We quote figures with their source rather than copying text, and each source keeps its own terms.",
        ] },
        { h: "Typefaces", p: [
          "EB Garamond (The EB Garamond Project Authors), Inter (The Inter Project Authors) and Caveat (The Caveat Project Authors), under the [SIL Open Font License 1.1](https://openfontlicense.org), served from this site through the Fontsource packages.",
        ] },
        { h: "Virtual reality", p: [
          "The controller and hand models for VR come from WebXR Input Profiles (`@webxr-input-profiles/assets`, © Amazon), MIT License.",
        ] },
        { h: "Software", p: [
          "React, three.js, React Three Fiber, drei, @react-three/xr, zustand, zod and the packages they rely on: {packages} open-source packages in all. [Every copyright notice and licence text](/licenses.txt) is in licenses.txt.",
        ] },
      ],
      trademarks: "Trademarks",
    },
    predicted: {
      title: "Predicted against measured",
      description: "Every structure in Zoomarium was measured atom by atom. This page compares those measurements with what a prediction from the sequence alone gets right, and where it does not.",
      intro: "Every specimen here is drawn from coordinates somebody measured in a laboratory. A prediction can now answer the same question in minutes, from the sequence alone. So how close does it come?",
      sections: [
        { h: "How the comparison works", p: [
          "For each protein in the atlas we find which protein it is, take the model that has already been published for it, lay the two structures on top of each other by matching their sequences, and measure how far apart the atoms end up. The distance is in ångströms (Å). A carbon atom is about 1.5 Å across, so a distance under half an ångström means the prediction and the experiment put the atoms in the same place.",
          "Each prediction also carries its own confidence: a number out of 100 for every residue. Both numbers are in the table below.",
          "All of it was worked out once, beforehand, and the answers stored here. Reading this page contacts nobody: your browser speaks only to this site.",
        ] },
        { h: "What it found", p: [
          "{chains} proteins across {variants} specimens. Half of them sit within {median} of the measured atoms, and {underHalf} of {chains} within half an ångström. For an ordinary, well-folded protein, a prediction made from the sequence alone is the same structure the experiment found.",
          "The prediction knows when to doubt itself. Where its own confidence was 95 or more ({sureN} proteins), it sat {sureMean} from the measurement on average. Where confidence was lower ({unsureN} proteins), {unsureMean}.",
          "Where it misses, the reason has a name. Calmodulin is the clearest case: taken whole, the prediction is several ångströms out, but superpose each of its two lobes on its own and each lands within a third of an ångström. The error is not in the shape of the protein but in the angle between its halves — which is exactly what calmodulin is famous for changing. The prediction is not wrong; it gives one answer to a question that has many.",
          "The largest distance in the table belongs to the amyloid fibril, and that is not really a failure either. The published prediction is of a single chain, while the measured structure is a stack of chains gripping one another. Its own confidence, below 60, says so before any measurement does.",
        ] },
        { h: "What is left out", p: [
          "The largest machines. A ribosome holds more than fifty different proteins, and predictions come one protein at a time, so comparing them would say nothing about how the machine fits together.",
          "Chains that exist only in a laboratory — an antibody from a cell line, a synthetic peptide — have no entry to predict from, and very short fragments are left out as well. So are the metals, haems and other guests a protein holds: a prediction of the protein alone never includes them, which makes some of these comparisons a little unfair to the measurement.",
        ] },
        { h: "Where this comes from", p: [
          "Predicted structures: the [AlphaFold Protein Structure Database](https://alphafold.ebi.ac.uk) at EMBL-EBI, shared under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (Jumper and others, Nature 596:583, 2021; Varadi and others, Nucleic Acids Research 50:D439, 2022).",
          "Measured structures: the Protein Data Bank, free of copyright restrictions. Each specimen names its own structure and the paper that described it, on its page, beside the [licences](@licenses).",
        ] },
      ],
      table: { title: "Protein by protein", caption: "Ordered by distance, the furthest first. Confidence is the prediction's own, out of 100.", entry: "Specimen", protein: "Protein", distance: "Distance", confidence: "Confidence" },
    },
    impressum: {
      title: "Legal notice (Impressum)",
      intro: "Who runs this website, as German law requires.",
      provider: "Provider (§ 18(1) MStV)",
      responsible: "Responsible for the content (§ 18(2) MStV)",
      contact: "Contact",
      binding: "The German version of this notice is the legally binding one.",
    },
    notFound: {
      title: "Page not found",
      description: "There is no page at this address, but every entry in the atlas is listed here.",
      intro: "There is no page at this address: it may have moved, or a letter may be missing. Every entry in the atlas is listed below.",
      home: "Open the atlas",
    },
  },

  es: {
    back: "Volver al atlas",
    language: "Idioma",
    // Shown above a page's text when the browser runs no script (site/site.mjs appPages).
    textOnly: "Esta es la página en texto. El modelo 3D y la lección necesitan JavaScript.",
    privacy: {
      title: "Privacidad",
      description: "Qué guarda Zoomarium y qué no: sin cuentas, sin cookies y sin rastreo. Tu progreso se queda en tu propio navegador.",
      intro: "Zoomarium es un atlas gratuito de las estructuras de la vida, hecho para todas las edades, también para niñas y niños. Está construido para que no haya nada tuyo que recoger.",
      sections: [
        { h: "En resumen", p: [
          "Sin cuentas, sin anuncios, sin cookies y sin rastreo. Contamos cuántas veces se abre cada página, y nada más (lo explicamos en «Lo que contamos»). Nada de lo que haces aquí se rastrea, se perfila ni se vende.",
          "Cada página, imagen y modelo 3D sale de este mismo sitio web. Mientras usas Zoomarium, tu navegador no contacta con ninguna otra empresa ni sitio, y la política de seguridad del sitio (su Content-Security-Policy) le indica que rechace todo lo demás.",
        ] },
        { h: "Lo que se queda en tu dispositivo", p: [
          "Tu progreso (las partes que encontraste, tus respuestas, tus tarjetas de repaso, un segundo idioma para los nombres de las partes y dónde lo dejaste) se guarda en el almacenamiento local de tu propio navegador, con el nombre `codex:v2`. Si ese registro llegara a dañarse, se guarda una copia a su lado como `codex:v2:corrupt`, para que no se pierda nada. Nunca sale de tu dispositivo, y al borrar los datos de este sitio en tu navegador desaparece.",
          "Añade `?persist=0` a la dirección de una página y no se guarda nada en absoluto.",
          "Lo que escribes en un recuadro «Con tus palabras» se queda en la pantalla y nunca se guarda. Un código de finalización no lleva ningún nombre, solo lo que hiciste, y va únicamente adonde tú lo enseñes. «Guardar el progreso en un archivo» escribe un archivo en tu dispositivo y en ningún otro sitio.",
        ] },
        { h: "Lo que contamos", p: [
          "Para saber qué páginas se leen, cada página que abres envía un breve mensaje a este mismo sitio web, no a ninguna otra empresa: la dirección de esa página, sin nada de lo que va después de un «?», y, en la primera página de una visita, el nombre del sitio que te trajo (por ejemplo, google.com) si tu navegador lo indica. El sitio suma 1 al recuento de ese día para esa página y no guarda nada más: ni dirección IP, ni datos del navegador, ni identificador, ni cookie. Los recuentos no se pueden relacionar contigo ni entre sí.",
          "Si tu navegador envía Global Privacy Control o «No rastrear» (Do Not Track), no se envía nada.",
        ] },
        { h: "Alojamiento", p: [
          "El sitio está alojado en Cloudflare. Como cualquier alojamiento web, Cloudflare recibe tu dirección IP y la dirección de la página que pides, para servirla y frenar ataques. Nosotros no guardamos registros propios. Cloudflare, Inc. tiene su sede en Estados Unidos y está certificada en el Marco de Privacidad de Datos UE-EE. UU.",
        ] },
        { h: "Enlaces a otros sitios", p: [
          "Las fuentes numeradas de cada página enlazan con revistas, bases de datos y otros sitios, que se abren con sus propias políticas de privacidad. Tu navegador no les envía la página de procedencia: no saben desde qué página llegaste.",
        ] },
        { h: "Tus derechos", p: [
          "Según el RGPD, servir el sitio de forma segura y contar qué páginas se leen para poder mejorarlas son nuestros intereses legítimos (art. 6.1.f). Puedes preguntar qué datos tuyos existen, pedir que se corrijan o se borren y reclamar ante una autoridad de protección de datos (en España, la AEPD).",
        ] },
        { h: "Responsable", p: [
          "Diego Penilla, Berlín (dirección postal en el [aviso legal](@impressum)). Preguntas y solicitudes: [hello@zoomarium.com](mailto:hello@zoomarium.com).",
        ] },
      ],
    },
    licenses: {
      title: "Licencias y créditos",
      description: "De dónde salen las estructuras, los datos, las tipografías y el software de Zoomarium, y con qué licencias se comparten.",
      intro: "Zoomarium está hecho con datos científicos abiertos y software de código abierto. Esta página los reconoce y dice en qué condiciones se usan.",
      sections: [
        { h: "Estructuras", p: [
          "Cada modelo 3D y cada dibujo se construye a partir de coordenadas atómicas del [Protein Data Bank](https://www.wwpdb.org), el archivo que mantiene el wwPDB y que sirve [RCSB PDB](https://www.rcsb.org). Los datos del PDB están libres de toda restricción de derechos de autor ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.es)). Cada página nombra su estructura como fuente 1, con el artículo que la describió y su DOI. Las {structures} estructuras aparecen en [licenses.txt](/licenses.txt).",
        ] },
        { h: "Secuencias de genes", p: [
          "Cuando una página lee un gen, su ADN codificante procede de un registro de la International Nucleotide Sequence Database Collaboration ([INSDC](https://www.insdc.org)), obtenido del [European Nucleotide Archive](https://www.ebi.ac.uk/ena). Los registros de la INSDC no tienen restricciones de uso ni requisitos de licencia; el crédito se da citando el registro, por eso el lector del gen indica su número de acceso y enlaza con él. Los registros figuran en [licenses.txt](/licenses.txt).",
        ] },
        { h: "Datos y cifras", p: [
          "Cada cifra y cada afirmación de una página cita su fuente publicada en la lista numerada del final de esa página: artículos de investigación, obras de referencia como BioNumbers y NCBI Bookshelf, y sitios oficiales. Citamos las cifras con su fuente en lugar de copiar textos, y cada fuente conserva sus propias condiciones.",
        ] },
        { h: "Tipografías", p: [
          "EB Garamond (The EB Garamond Project Authors), Inter (The Inter Project Authors) y Caveat (The Caveat Project Authors), con la [SIL Open Font License 1.1](https://openfontlicense.org), servidas desde este sitio mediante los paquetes de Fontsource.",
        ] },
        { h: "Realidad virtual", p: [
          "Los modelos de mandos y manos para RV proceden de WebXR Input Profiles (`@webxr-input-profiles/assets`, © Amazon), licencia MIT.",
        ] },
        { h: "Software", p: [
          "React, three.js, React Three Fiber, drei, @react-three/xr, zustand, zod y los paquetes de los que dependen: {packages} paquetes de código abierto en total. [Todos los avisos de copyright y textos de licencia](/licenses.txt) están en licenses.txt (en inglés).",
        ] },
      ],
      trademarks: "Marcas",
    },
    predicted: {
      title: "Predicho frente a medido",
      description: "Cada estructura de Zoomarium se midió átomo a átomo. Esta página compara esas medidas con lo que acierta una predicción hecha solo a partir de la secuencia, y con aquello en lo que no acierta.",
      intro: "Cada espécimen de aquí está dibujado a partir de coordenadas que alguien midió en un laboratorio. Hoy una predicción responde a la misma pregunta en minutos, solo a partir de la secuencia. ¿Cuánto se acerca?",
      sections: [
        { h: "Cómo se compara", p: [
          "Para cada proteína del atlas averiguamos de qué proteína se trata, tomamos el modelo ya publicado para ella, superponemos las dos estructuras haciendo coincidir sus secuencias y medimos a qué distancia quedan los átomos. La distancia va en ángstroms (Å). Un átomo de carbono mide unos 1,5 Å de ancho, así que una distancia menor de medio ángstrom significa que la predicción y el experimento colocan los átomos en el mismo sitio.",
          "Cada predicción lleva además su propia confianza: un número sobre 100 para cada residuo. Ambas cifras están en la tabla de abajo.",
          "Todo se calculó una vez, de antemano, y las respuestas se guardaron aquí. Leer esta página no contacta con nadie: tu navegador solo habla con este sitio.",
        ] },
        { h: "Qué se encontró", p: [
          "{chains} proteínas en {variants} especímenes. La mitad queda a menos de {median} de los átomos medidos, y {underHalf} de {chains} a menos de medio ángstrom. Para una proteína corriente y bien plegada, una predicción hecha solo con la secuencia es la misma estructura que halló el experimento.",
          "La predicción sabe cuándo dudar de sí misma. Donde su propia confianza fue de 95 o más ({sureN} proteínas), quedó a {sureMean} de la medida de media. Donde la confianza fue menor ({unsureN} proteínas), a {unsureMean}.",
          "Cuando falla, el motivo tiene nombre. La calmodulina es el caso más claro: entera, la predicción se aparta varios ángstroms, pero si se superpone cada uno de sus dos lóbulos por separado, cada uno queda a menos de un tercio de ángstrom. El error no está en la forma de la proteína, sino en el ángulo entre sus mitades, que es justo lo que la calmodulina es famosa por cambiar. La predicción no se equivoca: da una respuesta a una pregunta que tiene muchas.",
          "La mayor distancia de la tabla es la de la fibra amiloide, y tampoco es un fracaso. La predicción publicada es de una sola cadena, mientras que la estructura medida es una pila de cadenas agarradas entre sí. Su propia confianza, por debajo de 60, ya lo dice antes de medir nada.",
        ] },
        { h: "Qué queda fuera", p: [
          "Las máquinas más grandes. Un ribosoma reúne más de cincuenta proteínas distintas, y las predicciones llegan de una en una, así que compararlas no diría nada sobre cómo encaja la máquina.",
          "Las cadenas que solo existen en un laboratorio —un anticuerpo de una línea celular, un péptido sintético— no tienen una entrada de la que partir, y los fragmentos muy cortos también quedan fuera. Y lo mismo los metales, los hemos y los demás huéspedes que lleva una proteína: una predicción de la proteína sola nunca los incluye, lo que hace que algunas de estas comparaciones sean un poco injustas con la medida.",
        ] },
        { h: "De dónde viene esto", p: [
          "Estructuras predichas: la [AlphaFold Protein Structure Database](https://alphafold.ebi.ac.uk) del EMBL-EBI, compartida con licencia [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (Jumper y otros, Nature 596:583, 2021; Varadi y otros, Nucleic Acids Research 50:D439, 2022).",
          "Estructuras medidas: el Protein Data Bank, libre de restricciones de copyright. Cada espécimen nombra su estructura y el artículo que la describió en su propia página, junto a las [licencias](@licenses).",
        ] },
      ],
      table: { title: "Proteína a proteína", caption: "Ordenadas por distancia, primero la mayor. La confianza es la de la propia predicción, sobre 100.", entry: "Espécimen", protein: "Proteína", distance: "Distancia", confidence: "Confianza" },
    },
    impressum: {
      title: "Aviso legal (Impressum)",
      intro: "Quién gestiona este sitio web, como exige la ley alemana.",
      provider: "Responsable del sitio (§ 18.1 MStV)",
      responsible: "Responsable del contenido (§ 18.2 MStV)",
      contact: "Contacto",
      binding: "La versión alemana de este aviso es la jurídicamente vinculante.",
    },
    notFound: {
      title: "Página no encontrada",
      description: "No hay ninguna página en esta dirección, pero aquí están todas las entradas del atlas.",
      intro: "No hay ninguna página en esta dirección: quizá se movió o falta una letra. Abajo están todas las entradas del atlas.",
      home: "Abrir el atlas",
    },
  },

  "pt-BR": {
    back: "Voltar ao atlas",
    language: "Idioma",
    // Shown above a page's text when the browser runs no script (site/site.mjs appPages).
    textOnly: "Esta é a página em texto. O modelo 3D e a lição precisam de JavaScript.",
    privacy: {
      title: "Privacidade",
      description: "O que o Zoomarium guarda e o que não guarda: sem contas, sem cookies, sem rastreamento. Seu progresso fica no seu próprio navegador.",
      intro: "O Zoomarium é um atlas gratuito das estruturas da vida, feito para todas as idades, inclusive para crianças. Ele foi construído para que não exista nada sobre você para coletar.",
      sections: [
        { h: "Em resumo", p: [
          "Sem contas, sem anúncios, sem cookies e sem rastreamento. Contamos quantas vezes cada página é aberta, e nada mais (veja “O que contamos”). Nada do que você faz aqui é rastreado, perfilado ou vendido.",
          "Cada página, imagem e modelo 3D vem deste próprio site. Enquanto você usa o Zoomarium, seu navegador não entra em contato com nenhuma outra empresa ou site, e a política de segurança do site (sua Content-Security-Policy) manda o navegador recusar todo o resto.",
        ] },
        { h: "O que fica no seu dispositivo", p: [
          "Seu progresso (as partes que você encontrou, suas respostas, seus cartões de revisão, um segundo idioma para os nomes das partes e onde você parou) fica guardado no armazenamento local do seu próprio navegador, com o nome `codex:v2`. Se esse registro for danificado, uma cópia é guardada ao lado dele como `codex:v2:corrupt`, para que nada se perca. Ele nunca sai do seu dispositivo, e apagar os dados deste site no navegador o remove.",
          "Acrescente `?persist=0` ao endereço de uma página e nada é guardado.",
          "O que você escreve em uma caixa “Com suas palavras” fica na tela e nunca é salvo. Um código de conclusão não traz nenhum nome, só o que você fez, e vai apenas para onde você o mostrar. “Salvar o progresso em um arquivo” grava um arquivo no seu dispositivo e em nenhum outro lugar.",
        ] },
        { h: "O que contamos", p: [
          "Para saber quais páginas são lidas, cada página que você abre envia uma mensagem curta a este próprio site, e não a nenhuma outra empresa: o endereço dessa página, sem nada do que vem depois de um “?”, e, na primeira página de uma visita, o nome do site que trouxe você até aqui (por exemplo, google.com), se o seu navegador informar. O site soma 1 à contagem daquele dia para aquela página e não guarda mais nada: nem endereço IP, nem dados do navegador, nem identificador, nem cookie. As contagens não podem ser ligadas a você nem umas às outras.",
          "Se o seu navegador envia Global Privacy Control ou “Não rastrear” (Do Not Track), nada é enviado.",
        ] },
        { h: "Hospedagem", p: [
          "O site é hospedado pela Cloudflare. Como qualquer serviço de hospedagem, a Cloudflare recebe seu endereço IP e o endereço da página que você pede, para entregá-la e barrar ataques. Nós não guardamos registros próprios. A Cloudflare, Inc. tem sede nos Estados Unidos e é certificada no Quadro de Privacidade de Dados UE-EUA.",
        ] },
        { h: "Links para outros sites", p: [
          "As fontes numeradas de cada página levam a revistas científicas, bancos de dados e outros sites, que abrem sob suas próprias políticas de privacidade. Seu navegador não envia a eles a página de origem: eles não ficam sabendo de qual página você veio.",
        ] },
        { h: "Seus direitos", p: [
          "Pelo RGPD, o regulamento europeu de proteção de dados, entregar o site com segurança e contar quais páginas são lidas para poder melhorá-las são nossos interesses legítimos (art. 6(1)(f)). Você pode perguntar quais dados sobre você existem, pedir que sejam corrigidos ou apagados e reclamar junto a uma autoridade de proteção de dados.",
        ] },
        { h: "Responsável", p: [
          "Diego Penilla, Berlim (endereço postal no [aviso legal](@impressum)). Perguntas e pedidos: [hello@zoomarium.com](mailto:hello@zoomarium.com).",
        ] },
      ],
    },
    licenses: {
      title: "Licenças e créditos",
      description: "De onde vêm as estruturas, os dados, as fontes tipográficas e o software do Zoomarium, e sob quais licenças são compartilhados.",
      intro: "O Zoomarium é feito com dados científicos abertos e software de código aberto. Esta página dá o crédito a eles e diz sob quais condições são usados.",
      sections: [
        { h: "Estruturas", p: [
          "Cada modelo 3D e cada desenho é construído a partir de coordenadas atômicas do [Protein Data Bank](https://www.wwpdb.org), o arquivo mantido pelo wwPDB e servido pelo [RCSB PDB](https://www.rcsb.org). Os dados do PDB são livres de qualquer restrição de direitos autorais ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.pt-br)). Cada página nomeia sua estrutura como fonte 1, com o artigo que a descreveu e seu DOI. As {structures} estruturas estão listadas em [licenses.txt](/licenses.txt).",
        ] },
        { h: "Sequências de genes", p: [
          "Quando uma página lê um gene, seu DNA codificante vem de um registro da International Nucleotide Sequence Database Collaboration ([INSDC](https://www.insdc.org)), obtido do [European Nucleotide Archive](https://www.ebi.ac.uk/ena). Os registros da INSDC não têm restrições de uso nem exigências de licença; o crédito é dado citando o registro, por isso o leitor do gene mostra seu número de acesso e leva até ele. Os registros estão listados em [licenses.txt](/licenses.txt).",
        ] },
        { h: "Dados e números", p: [
          "Cada número e cada afirmação de uma página cita sua fonte publicada na lista numerada no fim dessa página: artigos científicos, obras de referência como BioNumbers e NCBI Bookshelf, e sites oficiais. Citamos os números com a fonte em vez de copiar textos, e cada fonte mantém seus próprios termos.",
        ] },
        { h: "Fontes tipográficas", p: [
          "EB Garamond (The EB Garamond Project Authors), Inter (The Inter Project Authors) e Caveat (The Caveat Project Authors), sob a [SIL Open Font License 1.1](https://openfontlicense.org), servidas por este site por meio dos pacotes do Fontsource.",
        ] },
        { h: "Realidade virtual", p: [
          "Os modelos de controles e mãos para RV vêm do WebXR Input Profiles (`@webxr-input-profiles/assets`, © Amazon), licença MIT.",
        ] },
        { h: "Software", p: [
          "React, three.js, React Three Fiber, drei, @react-three/xr, zustand, zod e os pacotes dos quais dependem: {packages} pacotes de código aberto no total. [Todos os avisos de copyright e textos de licença](/licenses.txt) estão em licenses.txt (em inglês).",
        ] },
      ],
      trademarks: "Marcas",
    },
    predicted: {
      title: "Previsto frente ao medido",
      description: "Cada estrutura do Zoomarium foi medida átomo a átomo. Esta página compara essas medidas com aquilo que uma previsão feita apenas a partir da sequência acerta — e com aquilo em que ela erra.",
      intro: "Cada espécime daqui é desenhado a partir de coordenadas que alguém mediu num laboratório. Hoje uma previsão responde à mesma pergunta em minutos, apenas a partir da sequência. Quão perto ela chega?",
      sections: [
        { h: "Como a comparação é feita", p: [
          "Para cada proteína do atlas descobrimos de que proteína se trata, tomamos o modelo já publicado para ela, sobrepomos as duas estruturas fazendo coincidir suas sequências e medimos a que distância os átomos ficam. A distância é dada em ångströms (Å). Um átomo de carbono tem cerca de 1,5 Å de largura, então uma distância menor que meio ångström significa que a previsão e o experimento colocam os átomos no mesmo lugar.",
          "Cada previsão traz também a sua própria confiança: um número de 0 a 100 para cada resíduo. Os dois números estão na tabela abaixo.",
          "Tudo foi calculado uma vez, de antemão, e as respostas ficaram guardadas aqui. Ler esta página não contata ninguém: seu navegador fala apenas com este site.",
        ] },
        { h: "O que foi encontrado", p: [
          "{chains} proteínas em {variants} espécimes. Metade delas fica a menos de {median} dos átomos medidos, e {underHalf} de {chains} a menos de meio ångström. Para uma proteína comum e bem enovelada, uma previsão feita só com a sequência é a mesma estrutura que o experimento encontrou.",
          "A previsão sabe quando duvidar de si mesma. Onde a sua própria confiança foi 95 ou mais ({sureN} proteínas), ela ficou a {sureMean} da medida, em média. Onde a confiança foi menor ({unsureN} proteínas), a {unsureMean}.",
          "Quando erra, o motivo tem nome. A calmodulina é o caso mais claro: inteira, a previsão se afasta vários ångströms, mas se sobrepusermos cada um dos seus dois lóbulos separadamente, cada um fica a menos de um terço de ångström. O erro não está na forma da proteína, e sim no ângulo entre suas metades — justamente o que a calmodulina é famosa por mudar. A previsão não está errada: ela dá uma resposta a uma pergunta que tem muitas.",
          "A maior distância da tabela é a da fibrila amiloide, e isso também não é bem uma falha. A previsão publicada é de uma única cadeia, enquanto a estrutura medida é uma pilha de cadeias agarradas umas às outras. A sua própria confiança, abaixo de 60, já diz isso antes de qualquer medida.",
        ] },
        { h: "O que fica de fora", p: [
          "As maiores máquinas. Um ribossomo reúne mais de cinquenta proteínas diferentes, e as previsões vêm uma proteína de cada vez, de modo que compará-las não diria nada sobre como a máquina se encaixa.",
          "Cadeias que só existem em laboratório — um anticorpo de uma linhagem celular, um peptídeo sintético — não têm um registro do qual partir, e fragmentos muito curtos também ficam de fora. O mesmo vale para os metais, os hemes e os demais hóspedes que uma proteína carrega: uma previsão da proteína sozinha nunca os inclui, o que torna algumas destas comparações um pouco injustas com a medida.",
        ] },
        { h: "De onde isto vem", p: [
          "Estruturas previstas: o [AlphaFold Protein Structure Database](https://alphafold.ebi.ac.uk) do EMBL-EBI, compartilhado sob [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (Jumper e outros, Nature 596:583, 2021; Varadi e outros, Nucleic Acids Research 50:D439, 2022).",
          "Estruturas medidas: o Protein Data Bank, livre de restrições de direitos autorais. Cada espécime nomeia a sua estrutura e o artigo que a descreveu na própria página, ao lado das [licenças](@licenses).",
        ] },
      ],
      table: { title: "Proteína por proteína", caption: "Em ordem de distância, a maior primeiro. A confiança é a da própria previsão, de 0 a 100.", entry: "Espécime", protein: "Proteína", distance: "Distância", confidence: "Confiança" },
    },
    impressum: {
      title: "Aviso legal (Impressum)",
      intro: "Quem mantém este site, como exige a lei alemã.",
      provider: "Responsável pelo site (§ 18, inciso 1, MStV)",
      responsible: "Responsável pelo conteúdo (§ 18, inciso 2, MStV)",
      contact: "Contato",
      binding: "A versão em alemão deste aviso é a juridicamente vinculante.",
    },
    notFound: {
      title: "Página não encontrada",
      description: "Não há nenhuma página neste endereço, mas todas as entradas do atlas estão aqui.",
      intro: "Não há nenhuma página neste endereço: talvez ela tenha mudado de lugar ou falte uma letra. Todas as entradas do atlas estão listadas abaixo.",
      home: "Abrir o atlas",
    },
  },

  fr: {
    back: "Retour à l’atlas",
    language: "Langue",
    // Shown above a page's text when the browser runs no script (site/site.mjs appPages).
    textOnly: "Voici la page sous forme de texte. Le modèle 3D et la leçon ont besoin de JavaScript.",
    privacy: {
      title: "Confidentialité",
      description: "Ce que Zoomarium conserve et ce qu’il ne conserve pas : ni compte, ni cookie, ni pistage. Votre progression reste dans votre propre navigateur.",
      intro: "Zoomarium est un atlas gratuit des structures du vivant, fait pour tous les âges, enfants compris. Il est conçu pour qu’il n’y ait rien à collecter sur vous.",
      sections: [
        { h: "En bref", p: [
          "Ni compte, ni publicité, ni cookie, ni pistage. Nous comptons combien de fois chaque page est ouverte, et rien de plus (voir « Ce que nous comptons »). Rien de ce que vous faites ici n’est suivi, profilé ou vendu.",
          "Chaque page, chaque image et chaque modèle 3D vient de ce site lui-même. Pendant que vous utilisez Zoomarium, votre navigateur ne contacte aucune autre entreprise ni aucun autre site, et la politique de sécurité du site (sa Content-Security-Policy) lui demande de refuser tout le reste.",
        ] },
        { h: "Ce qui reste sur votre appareil", p: [
          "Votre progression (les parties trouvées, vos réponses, vos cartes de révision, une seconde langue pour les noms des parties et l’endroit où vous vous êtes arrêté) est conservée dans le stockage local de votre propre navigateur, sous le nom `codex:v2`. Si cet enregistrement venait à être endommagé, une copie est gardée à côté sous le nom `codex:v2:corrupt`, pour que rien ne soit perdu. Il ne quitte jamais votre appareil, et effacer les données de ce site dans votre navigateur le supprime.",
          "Ajoutez `?persist=0` à l’adresse d’une page et rien n’est conservé.",
          "Ce que vous écrivez dans une case « Avec vos mots » reste à l’écran et n’est jamais enregistré. Un code de fin ne contient aucun nom, seulement ce que vous avez fait, et ne va que là où vous le montrez. « Enregistrer la progression dans un fichier » écrit un fichier sur votre appareil, et nulle part ailleurs.",
        ] },
        { h: "Ce que nous comptons", p: [
          "Pour savoir quelles pages sont lues, chaque page que vous ouvrez envoie un court message à ce site lui-même, et à aucune autre entreprise : l’adresse de cette page, sans ce qui suit un « ? », et, pour la première page d’une visite, le nom du site qui vous y a mené (par exemple google.com) si votre navigateur le transmet. Le site ajoute 1 au compte du jour pour cette page et ne garde rien d’autre : ni adresse IP, ni détails du navigateur, ni identifiant, ni cookie. Les comptes ne peuvent être rattachés ni à vous, ni les uns aux autres.",
          "Si votre navigateur envoie Global Privacy Control ou « Ne pas me pister » (Do Not Track), rien n’est envoyé.",
        ] },
        { h: "Hébergement", p: [
          "Le site est hébergé par Cloudflare. Comme tout hébergeur, Cloudflare reçoit votre adresse IP et l’adresse de la page demandée, pour la livrer et bloquer les attaques. Nous ne conservons aucun journal de notre côté. Cloudflare, Inc. est établie aux États-Unis et certifiée au titre du cadre de protection des données UE-États-Unis.",
        ] },
        { h: "Liens vers d’autres sites", p: [
          "Les sources numérotées de chaque page renvoient à des revues, des bases de données et d’autres sites, qui s’ouvrent sous leur propre politique de confidentialité. Votre navigateur ne leur transmet pas la page d’origine : ils ne savent pas de quelle page vous venez.",
        ] },
        { h: "Vos droits", p: [
          "Au titre du RGPD, la mise à disposition sécurisée du site, ainsi que le comptage des pages lues pour pouvoir les améliorer, relèvent de nos intérêts légitimes (art. 6, paragraphe 1, point f). Vous pouvez demander quelles données vous concernant existent, les faire rectifier ou effacer, et introduire une réclamation auprès d’une autorité de protection des données (en France, la CNIL).",
        ] },
        { h: "Responsable", p: [
          "Diego Penilla, Berlin (adresse postale dans les [mentions légales](@impressum)). Questions et demandes : [hello@zoomarium.com](mailto:hello@zoomarium.com).",
        ] },
      ],
    },
    licenses: {
      title: "Licences et crédits",
      description: "D’où viennent les structures, les données, les polices et les logiciels de Zoomarium, et sous quelles licences ils sont partagés.",
      intro: "Zoomarium est fait de données scientifiques ouvertes et de logiciels libres. Cette page les crédite et indique leurs conditions.",
      sections: [
        { h: "Structures", p: [
          "Chaque modèle 3D et chaque dessin est construit à partir des coordonnées atomiques de la [Protein Data Bank](https://www.wwpdb.org), l’archive tenue par le wwPDB et diffusée par [RCSB PDB](https://www.rcsb.org). Les données de la PDB sont libres de toute restriction de droit d’auteur ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.fr)). Chaque page nomme sa structure en source 1, avec l’article qui l’a décrite et son DOI. Les {structures} structures sont listées dans [licenses.txt](/licenses.txt).",
        ] },
        { h: "Séquences de gènes", p: [
          "Lorsqu’une page lit un gène, son ADN codant provient d’un enregistrement de l’International Nucleotide Sequence Database Collaboration ([INSDC](https://www.insdc.org)), obtenu auprès de l’[European Nucleotide Archive](https://www.ebi.ac.uk/ena). Les enregistrements de l’INSDC ne comportent ni restriction d’usage ni exigence de licence ; on les crédite en les citant : le lecteur du gène indique donc leur numéro d’accession et y renvoie. Ils sont listés dans [licenses.txt](/licenses.txt).",
        ] },
        { h: "Données et chiffres", p: [
          "Chaque chiffre et chaque affirmation d’une page cite sa source publiée dans la liste numérotée en bas de cette page : articles de recherche, ouvrages de référence comme BioNumbers et le NCBI Bookshelf, et sites officiels. Nous citons les chiffres avec leur source plutôt que de copier des textes, et chaque source garde ses propres conditions.",
        ] },
        { h: "Polices", p: [
          "EB Garamond (The EB Garamond Project Authors), Inter (The Inter Project Authors) et Caveat (The Caveat Project Authors), sous [SIL Open Font License 1.1](https://openfontlicense.org), servies par ce site grâce aux paquets Fontsource.",
        ] },
        { h: "Réalité virtuelle", p: [
          "Les modèles de manettes et de mains pour la RV viennent de WebXR Input Profiles (`@webxr-input-profiles/assets`, © Amazon), licence MIT.",
        ] },
        { h: "Logiciels", p: [
          "React, three.js, React Three Fiber, drei, @react-three/xr, zustand, zod et les paquets dont ils dépendent : {packages} paquets libres en tout. [Toutes les mentions de droit d’auteur et tous les textes de licence](/licenses.txt) se trouvent dans licenses.txt (en anglais).",
        ] },
      ],
      trademarks: "Marques",
    },
    predicted: {
      title: "Prédit face au mesuré",
      description: "Chaque structure de Zoomarium a été mesurée atome par atome. Cette page compare ces mesures à ce qu'une prédiction faite à partir de la seule séquence réussit — et à ce qu'elle manque.",
      intro: "Chaque spécimen présenté ici est dessiné à partir de coordonnées mesurées en laboratoire. Une prédiction répond aujourd'hui à la même question en quelques minutes, à partir de la seule séquence. À quel point s'en approche-t-elle ?",
      sections: [
        { h: "Comment la comparaison est faite", p: [
          "Pour chaque protéine de l'atlas, nous cherchons de quelle protéine il s'agit, nous prenons le modèle déjà publié pour elle, nous superposons les deux structures en faisant correspondre leurs séquences, et nous mesurons l'écart entre les atomes. La distance est donnée en ångströms (Å). Un atome de carbone fait environ 1,5 Å de large : une distance inférieure à un demi-ångström signifie que la prédiction et l'expérience placent les atomes au même endroit.",
          "Chaque prédiction porte aussi sa propre confiance : une note sur 100 pour chaque résidu. Les deux nombres figurent dans le tableau ci-dessous.",
          "Tout cela a été calculé une fois, à l'avance, et les réponses sont conservées ici. Lire cette page ne contacte personne : votre navigateur ne parle qu'à ce site.",
        ] },
        { h: "Ce que cela donne", p: [
          "{chains} protéines dans {variants} spécimens. La moitié se tient à moins de {median} des atomes mesurés, et {underHalf} sur {chains} à moins d'un demi-ångström. Pour une protéine ordinaire et bien repliée, une prédiction faite à partir de la seule séquence est la structure même que l'expérience a trouvée.",
          "La prédiction sait quand douter d'elle-même. Là où sa propre confiance atteignait 95 ou plus ({sureN} protéines), elle se tenait en moyenne à {sureMean} de la mesure. Là où la confiance était plus faible ({unsureN} protéines), à {unsureMean}.",
          "Quand elle manque sa cible, la raison a un nom. La calmoduline est le cas le plus clair : prise entière, la prédiction s'écarte de plusieurs ångströms, mais si l'on superpose chacun de ses deux lobes séparément, chacun tombe à moins d'un tiers d'ångström. L'erreur n'est pas dans la forme de la protéine mais dans l'angle entre ses moitiés — précisément ce que la calmoduline est réputée changer. La prédiction n'a pas tort : elle donne une réponse à une question qui en admet plusieurs.",
          "La plus grande distance du tableau est celle de la fibrille amyloïde, et ce n'est pas non plus un échec. La prédiction publiée porte sur une seule chaîne, alors que la structure mesurée est un empilement de chaînes agrippées les unes aux autres. Sa propre confiance, inférieure à 60, le dit avant toute mesure.",
        ] },
        { h: "Ce qui est laissé de côté", p: [
          "Les plus grandes machines. Un ribosome réunit plus de cinquante protéines différentes, et les prédictions arrivent une protéine à la fois : les comparer ne dirait rien de la façon dont la machine s'assemble.",
          "Les chaînes qui n'existent qu'en laboratoire — un anticorps issu d'une lignée cellulaire, un peptide de synthèse — n'ont aucune fiche d'où partir, et les fragments très courts sont également écartés. Il en va de même des métaux, des hèmes et des autres hôtes qu'une protéine abrite : une prédiction de la seule protéine ne les comprend jamais, ce qui rend certaines de ces comparaisons un peu injustes envers la mesure.",
        ] },
        { h: "D'où cela vient", p: [
          "Structures prédites : l'[AlphaFold Protein Structure Database](https://alphafold.ebi.ac.uk) de l'EMBL-EBI, partagée sous [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (Jumper et coll., Nature 596:583, 2021 ; Varadi et coll., Nucleic Acids Research 50:D439, 2022).",
          "Structures mesurées : la Protein Data Bank, libre de toute restriction de droit d'auteur. Chaque spécimen nomme sa structure et l'article qui l'a décrite sur sa propre page, à côté des [licences](@licenses).",
        ] },
      ],
      table: { title: "Protéine par protéine", caption: "Classées par distance, la plus grande d'abord. La confiance est celle de la prédiction elle-même, sur 100.", entry: "Spécimen", protein: "Protéine", distance: "Distance", confidence: "Confiance" },
    },
    impressum: {
      title: "Mentions légales (Impressum)",
      intro: "Qui gère ce site, comme l’exige la loi allemande.",
      provider: "Prestataire (§ 18, al. 1 MStV)",
      responsible: "Responsable du contenu (§ 18, al. 2 MStV)",
      contact: "Contact",
      binding: "La version allemande de ces mentions fait foi.",
    },
    notFound: {
      title: "Page introuvable",
      description: "Il n’y a aucune page à cette adresse, mais toutes les entrées de l’atlas sont ici.",
      intro: "Il n’y a aucune page à cette adresse : elle a peut-être changé de place, ou il manque une lettre. Toutes les entrées de l’atlas sont listées ci-dessous.",
      home: "Ouvrir l’atlas",
    },
  },

  de: {
    back: "Zurück zum Atlas",
    language: "Sprache",
    // Shown above a page's text when the browser runs no script (site/site.mjs appPages).
    textOnly: "Das ist die Seite als Text. Das 3D-Modell und die Lektion brauchen JavaScript.",
    privacy: {
      title: "Datenschutz",
      description: "Was Zoomarium speichert und was nicht: keine Konten, keine Cookies, kein Tracking. Dein Fortschritt bleibt in deinem eigenen Browser.",
      intro: "Zoomarium ist ein kostenloser Atlas der Strukturen des Lebens, gemacht für jedes Alter, auch für Kinder. Er ist so gebaut, dass es über dich nichts zu sammeln gibt.",
      sections: [
        { h: "Kurz gesagt", p: [
          "Keine Konten, keine Werbung, keine Cookies und kein Tracking. Wir zählen, wie oft jede Seite geöffnet wird, und sonst nichts (siehe „Was wir zählen“). Nichts, was du hier tust, wird verfolgt, ausgewertet oder verkauft.",
          "Jede Seite, jedes Bild und jedes 3D-Modell kommt von dieser Website selbst. Während du Zoomarium nutzt, kontaktiert dein Browser kein anderes Unternehmen und keine andere Website, und die Sicherheitsrichtlinie der Website (ihre Content-Security-Policy) weist den Browser an, alles andere abzulehnen.",
        ] },
        { h: "Was auf deinem Gerät bleibt", p: [
          "Dein Fortschritt (die Teile, die du gefunden hast, deine Antworten, deine Lernkarten, eine zweite Sprache für die Namen der Teile und wo du aufgehört hast) liegt im lokalen Speicher deines eigenen Browsers, unter dem Namen `codex:v2`. Falls dieser Eintrag je beschädigt wird, bleibt daneben eine Kopie als `codex:v2:corrupt`, damit nichts verloren geht. Er verlässt dein Gerät nie; wenn du die Daten dieser Website im Browser löschst, ist er weg.",
          "Häng `?persist=0` an die Adresse einer Seite, und es wird gar nichts gespeichert.",
          "Was du in ein Feld „In deinen Worten“ schreibst, bleibt auf dem Bildschirm und wird nie gespeichert. Ein Abschlusscode enthält keinen Namen, nur was du getan hast, und geht nur dorthin, wo du ihn zeigst. „Fortschritt in einer Datei speichern“ schreibt eine Datei auf dein Gerät und nirgendwo sonst hin.",
        ] },
        { h: "Was wir zählen", p: [
          "Damit wir wissen, welche Seiten gelesen werden, schickt jede Seite, die du öffnest, eine kurze Nachricht an diese Website selbst, an kein anderes Unternehmen: die Adresse der Seite, ohne alles, was nach einem „?“ folgt, und bei der ersten Seite eines Besuchs den Namen der Website, die dich hergeführt hat (etwa google.com), falls dein Browser ihn mitteilt. Die Website zählt für diese Seite an diesem Tag 1 dazu und speichert sonst nichts: keine IP-Adresse, keine Browserdaten, keine Kennung und kein Cookie. Die Zählungen lassen sich weder dir noch einander zuordnen.",
          "Sendet dein Browser Global Privacy Control oder „Do Not Track“, wird nichts gesendet.",
        ] },
        { h: "Hosting", p: [
          "Die Website wird von Cloudflare gehostet. Wie jeder Webhoster erhält Cloudflare deine IP-Adresse und die Adresse der angefragten Seite, um sie auszuliefern und Angriffe abzuwehren. Wir selbst speichern keine Logs. Cloudflare, Inc. hat ihren Sitz in den USA und ist nach dem EU-US-Datenschutzrahmen (Data Privacy Framework) zertifiziert.",
        ] },
        { h: "Links zu anderen Websites", p: [
          "Die nummerierten Quellen jeder Seite führen zu Fachzeitschriften, Datenbanken und anderen Websites, die mit ihren eigenen Datenschutzerklärungen öffnen. Dein Browser sendet ihnen keinen Referrer: Sie erfahren nicht, von welcher Seite du kommst.",
        ] },
        { h: "Deine Rechte", p: [
          "Nach der DSGVO sind die sichere Bereitstellung der Website und das Zählen gelesener Seiten, um sie zu verbessern, unsere berechtigten Interessen (Art. 6 Abs. 1 lit. f). Du kannst erfragen, welche Daten über dich vorliegen, sie berichtigen oder löschen lassen und dich bei einer Datenschutzaufsichtsbehörde beschweren.",
        ] },
        { h: "Verantwortlich", p: [
          "Diego Penilla, Berlin (Postanschrift im [Impressum](@impressum)). Fragen und Anliegen: [hello@zoomarium.com](mailto:hello@zoomarium.com).",
        ] },
      ],
    },
    licenses: {
      title: "Lizenzen und Credits",
      description: "Woher die Strukturen, Daten, Schriften und die Software von Zoomarium stammen und unter welchen Lizenzen sie geteilt werden.",
      intro: "Zoomarium ist aus offenen Forschungsdaten und Open-Source-Software gebaut. Diese Seite nennt sie und ihre Bedingungen.",
      sections: [
        { h: "Strukturen", p: [
          "Jedes 3D-Modell und jede Zeichnung ist nach Atomkoordinaten aus der [Protein Data Bank](https://www.wwpdb.org) gebaut, dem Archiv, das die wwPDB pflegt und [RCSB PDB](https://www.rcsb.org) bereitstellt. PDB-Daten sind frei von allen urheberrechtlichen Einschränkungen ([CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/deed.de)). Jede Seite nennt ihre Struktur als Quelle 1, mit dem Fachartikel, der sie beschrieben hat, und seiner DOI. Alle {structures} Strukturen stehen in [licenses.txt](/licenses.txt).",
        ] },
        { h: "Gensequenzen", p: [
          "Wo eine Seite ein Gen liest, stammt dessen codierende DNA aus einem Eintrag der International Nucleotide Sequence Database Collaboration ([INSDC](https://www.insdc.org)), abgerufen vom [European Nucleotide Archive](https://www.ebi.ac.uk/ena). INSDC-Einträge unterliegen keinen Nutzungsbeschränkungen oder Lizenzauflagen; gewürdigt werden sie, indem man sie zitiert. Deshalb nennt der Gen-Leser die Zugangsnummer und verlinkt den Eintrag. Die Einträge stehen in [licenses.txt](/licenses.txt).",
        ] },
        { h: "Fakten und Zahlen", p: [
          "Jede Zahl und jede Aussage auf einer Seite nennt ihre veröffentlichte Quelle in der nummerierten Liste unten auf dieser Seite: Fachartikel, Nachschlagewerke wie BioNumbers und das NCBI Bookshelf sowie offizielle Websites. Wir zitieren Zahlen mit ihrer Quelle, statt Texte zu kopieren, und jede Quelle behält ihre eigenen Bedingungen.",
        ] },
        { h: "Schriften", p: [
          "EB Garamond (The EB Garamond Project Authors), Inter (The Inter Project Authors) und Caveat (The Caveat Project Authors), unter der [SIL Open Font License 1.1](https://openfontlicense.org), ausgeliefert von dieser Website über die Fontsource-Pakete.",
        ] },
        { h: "Virtuelle Realität", p: [
          "Die Controller- und Handmodelle für VR stammen aus WebXR Input Profiles (`@webxr-input-profiles/assets`, © Amazon), MIT-Lizenz.",
        ] },
        { h: "Software", p: [
          "React, three.js, React Three Fiber, drei, @react-three/xr, zustand, zod und die Pakete, auf denen sie aufbauen: insgesamt {packages} Open-Source-Pakete. [Alle Urheberrechtshinweise und Lizenztexte](/licenses.txt) stehen in licenses.txt (auf Englisch).",
        ] },
      ],
      trademarks: "Marken",
    },
    predicted: {
      title: "Vorhersage gegen Messung",
      description: "Jede Struktur in Zoomarium wurde Atom für Atom gemessen. Diese Seite hält diesen Messungen gegenüber, was eine Vorhersage allein aus der Sequenz trifft — und was nicht.",
      intro: "Jedes Exemplar hier ist nach Koordinaten gezeichnet, die jemand im Labor gemessen hat. Eine Vorhersage beantwortet dieselbe Frage heute in Minuten, allein aus der Sequenz. Wie nah kommt sie heran?",
      sections: [
        { h: "Wie verglichen wird", p: [
          "Für jedes Protein des Atlas suchen wir, um welches Protein es sich handelt, nehmen das dafür bereits veröffentlichte Modell, legen die beiden Strukturen über ihre Sequenzen zur Deckung und messen, wie weit die Atome auseinanderliegen. Der Abstand steht in Ångström (Å). Ein Kohlenstoffatom ist etwa 1,5 Å breit; ein Abstand unter einem halben Ångström heißt also, dass Vorhersage und Experiment die Atome an denselben Ort setzen.",
          "Jede Vorhersage trägt außerdem ihre eigene Zuversicht: eine Zahl von 0 bis 100 für jeden Rest. Beide Zahlen stehen in der Tabelle unten.",
          "Das alles wurde einmal vorab gerechnet, und die Antworten liegen hier. Diese Seite zu lesen kontaktiert niemanden: Ihr Browser spricht nur mit dieser Website.",
        ] },
        { h: "Was dabei herauskam", p: [
          "{chains} Proteine in {variants} Exemplaren. Die Hälfte liegt innerhalb von {median} von den gemessenen Atomen, {underHalf} von {chains} innerhalb eines halben Ångström. Für ein gewöhnliches, gut gefaltetes Protein ist eine Vorhersage allein aus der Sequenz dieselbe Struktur, die das Experiment gefunden hat.",
          "Die Vorhersage weiß, wann sie an sich zweifeln sollte. Wo ihre eigene Zuversicht 95 oder höher war ({sureN} Proteine), lag sie im Mittel {sureMean} von der Messung entfernt. Wo die Zuversicht geringer war ({unsureN} Proteine), {unsureMean}.",
          "Wo sie danebenliegt, hat der Grund einen Namen. Calmodulin ist der klarste Fall: als Ganzes weicht die Vorhersage um mehrere Ångström ab, legt man aber jeden seiner beiden Lappen für sich zur Deckung, bleibt jeder unter einem Drittel Ångström. Der Fehler steckt nicht in der Form des Proteins, sondern im Winkel zwischen seinen Hälften — genau dem, wofür Calmodulin bekannt ist. Die Vorhersage irrt nicht; sie gibt eine Antwort auf eine Frage, die viele hat.",
          "Der größte Abstand der Tabelle gehört der Amyloid-Fibrille, und auch das ist kein Versagen. Die veröffentlichte Vorhersage gilt einer einzelnen Kette, während die gemessene Struktur ein Stapel ineinandergreifender Ketten ist. Ihre eigene Zuversicht, unter 60, sagt das vor jeder Messung.",
        ] },
        { h: "Was fehlt", p: [
          "Die größten Maschinen. Ein Ribosom vereint mehr als fünfzig verschiedene Proteine, und Vorhersagen kommen Protein für Protein: sie zu vergleichen sagte nichts darüber, wie die Maschine zusammenpasst.",
          "Ketten, die es nur im Labor gibt — ein Antikörper aus einer Zelllinie, ein synthetisches Peptid —, haben keinen Eintrag, aus dem sich vorhersagen ließe, und sehr kurze Bruchstücke bleiben ebenfalls außen vor. Ebenso die Metalle, Häme und anderen Gäste, die ein Protein trägt: eine Vorhersage des Proteins allein enthält sie nie, was manche dieser Vergleiche der Messung gegenüber etwas unfair macht.",
        ] },
        { h: "Woher das stammt", p: [
          "Vorhergesagte Strukturen: die [AlphaFold Protein Structure Database](https://alphafold.ebi.ac.uk) des EMBL-EBI, geteilt unter [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) (Jumper u. a., Nature 596:583, 2021; Varadi u. a., Nucleic Acids Research 50:D439, 2022).",
          "Gemessene Strukturen: die Protein Data Bank, frei von urheberrechtlichen Beschränkungen. Jedes Exemplar nennt seine Struktur und die Arbeit, die sie beschrieben hat, auf seiner eigenen Seite, neben den [Lizenzen](@licenses).",
        ] },
      ],
      table: { title: "Protein für Protein", caption: "Nach Abstand geordnet, der größte zuerst. Die Zuversicht ist die der Vorhersage selbst, von 0 bis 100.", entry: "Exemplar", protein: "Protein", distance: "Abstand", confidence: "Zuversicht" },
    },
    impressum: {
      title: "Impressum",
      intro: "Angaben zum Anbieter dieser Website.",
      provider: "Angaben gemäß § 18 Abs. 1 MStV",
      responsible: "Verantwortlich für den Inhalt nach § 18 Abs. 2 MStV",
      contact: "Kontakt",
      binding: "",
    },
    notFound: {
      title: "Seite nicht gefunden",
      description: "Unter dieser Adresse gibt es keine Seite, aber hier stehen alle Einträge des Atlas.",
      intro: "Unter dieser Adresse gibt es keine Seite: Vielleicht ist sie umgezogen, oder ein Buchstabe fehlt. Unten stehen alle Einträge des Atlas.",
      home: "Atlas öffnen",
    },
  },
};
