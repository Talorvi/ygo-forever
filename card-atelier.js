// Ramka nowego wyglądu karty (podgląd) z modułu „Atelier kart” (źródła od właściciela projektu, Atelier-kart-zrodla.zip, 19.12.2026:
// src/frames.js i src/renderer.js), przeniesiona do czystego JS bez DOM i bez node:*. Skład SVG w jednostkach 0,1 mm karty 63 × 88 mm:
// ramka z miedzianym obramowaniem w kolorze rodzaju karty, pasek nazwy (DM Sans Bold), klejnot atrybutu,
// gwiazdki / ranga, ikony zaklęć i pułapek, strzałki Link, ornamenty przy ilustracji, pole Pendulum ze skalami, papierowe pole tekstu
// z „[ TYP ]” i linią ATK / DEF. Zmiany względem źródła: stały układ (AT_BOX: ilustracja, pole tekstu i stopka w tym samym miejscu dla
// każdego rodzaju karty; Pendulum na dole ilustracji), tekst efektu nie jest składany w SVG (pole tekstu i Pendulum to HTML z PSCT
// aplikacji, studio-card2.js, czcionka dopasowana do pola), identyfikatory SVG mają przedrostek karty, a gwiazdka poziomu i znaki
// ZIEMIA / Zaklęcie są rysowane wektorowo zamiast wycinków ze skanów kart (grafik kart nie ma w repozytorium).
// Znaki atrybutów: ścieżki z Noto Serif CJK (SIL OFL 1.1); metryki: Liberation Serif Bold 2.1.5 (SIL OFL 1.1), third-party/atelier.
// ui-design: keep literal-color — barwy ramek, miedzi, papieru i klejnotów to paleta modułu Atelier (farby SVG), nie kolory interfejsu.
export const AT_W=630,AT_H=880
// Paleta ramek: [ciemny, środkowy, krawędź, jasny] (frames.js).
const AT_PALETTE={effect:['#301910','#8a4224','#ffc389','#fff2cb'],normal:['#6d4307','#d5a333','#ffdf7b','#fff9d1'],ritual:['#09274d','#2867b9','#7dbfff','#effbff'],
 fusion:['#331153','#8433a4','#d49af7','#fff4ff'],synchro:['#97a4ad','#e9eeee','#64798c','#fff'],xyz:['#10101b','#313143','#d3b376','#fff6d2'],link:['#051c43','#1051ac','#58bcf9','#c2faff'],
 token:['#303336','#858e96','#d7ded9','#fff'],spell:['#02352f','#068a78','#64e4ca','#e5fffa'],trap:['#4c0d34','#b02472','#ff8ac5','#ffecf6']}
// Atrybut: znak i barwa klejnotu (frames.js; 地 i 魔 nie mają ścieżki w źródle, więc są tekstem z krojem CJK systemu).
const AT_ATTR={EARTH:['地','#643016'],WATER:['水','#196bd3'],FIRE:['炎','#ce2613'],WIND:['風','#12805f'],LIGHT:['光','#ac8321'],DARK:['闇','#71348e'],DIVINE:['神','#c17020'],
 SPELL:['魔','#218c92'],TRAP:['罠','#a72263']}
const AT_GLYPHS={"光":"M129 784 120 779C169 710 215 612 222 526C339 426 450 673 129 784ZM753 793C716 691 666 574 630 506L640 497C717 549 801 625 871 706C894 703 909 711 914 722ZM436 849V454H30L38 425H302C296 208 242 41 27 -77L32 -89C329 -2 417 174 437 425H541V43C541 -39 565 -61 668 -61H766C932 -61 975 -38 975 11C975 34 968 48 936 62L932 221H922C901 150 884 89 872 69C866 58 860 54 847 53C834 52 808 52 778 52H697C667 52 661 57 661 74V425H943C958 425 968 430 971 441C925 481 849 538 849 538L782 454H558V808C585 812 593 822 595 836Z","闇":"M579 191V118H411V191ZM316 219V-61H329C369 -61 411 -40 411 -31V-14H579V-56H595C626 -56 676 -38 677 -31V176C694 180 707 188 713 195L616 268L570 219H416L316 260ZM411 14V90H579V14ZM533 775V502L441 511C450 515 456 519 456 521V732C473 736 486 744 492 751L389 828L339 775H200L83 826V-89H102C153 -89 195 -61 195 -46V534H349V492H367C389 492 417 500 436 508V439H242L250 411H341C355 389 369 351 365 317C376 307 388 301 399 300H225L233 271H752C765 271 775 276 778 287C743 317 689 357 689 357L641 300H560C589 323 618 350 636 373C657 372 669 381 672 393L599 411H733C747 411 756 416 759 427C726 456 673 496 673 496L627 439H543V476C563 480 570 488 571 499L557 500C599 503 641 524 641 534H800V59C800 46 797 40 781 40C764 40 688 45 688 45V31C729 24 746 11 758 -6C770 -23 774 -51 776 -88C899 -77 914 -33 914 47V728C934 732 949 741 956 749L843 836L790 775H646L533 820ZM378 411H552C546 376 535 334 524 300H417C463 309 488 379 378 411ZM349 747V671H195V747ZM195 643H349V563H195ZM800 747V671H641V747ZM641 643H800V563H641Z","水":"M815 679C781 613 714 509 651 429C610 504 578 594 559 703V805C585 809 592 818 594 832L439 848V64C439 50 433 44 415 44C390 44 267 52 267 52V38C324 29 349 16 368 -3C386 -22 393 -49 397 -88C540 -76 559 -29 559 55V631C608 304 710 140 868 10C885 65 922 106 971 115L975 126C862 182 748 265 665 405C758 458 852 527 913 579C937 576 947 581 953 591ZM44 555 53 526H277C245 337 167 142 21 17L30 6C250 120 351 313 398 510C421 512 430 515 437 525L331 617L271 555Z","炎":"M249 367C248 306 204 255 163 235C131 220 109 192 120 155C133 117 182 107 217 127C269 156 308 241 263 367ZM260 798C257 747 213 701 175 684C145 669 123 641 135 606C146 569 196 560 228 579C276 607 310 685 274 798ZM735 396C706 346 647 265 594 204C556 258 537 326 529 412C551 415 560 424 563 438L400 452C397 218 405 52 28 -74L36 -88C442 -3 506 135 523 317C548 103 619 -30 867 -89C874 -21 910 13 970 27L971 38C787 63 676 107 610 184C692 214 775 256 834 289C857 284 867 289 873 299ZM737 814C693 734 638 652 595 603C568 608 539 613 508 617C529 674 533 737 537 806C559 809 569 819 571 833L410 846C407 638 412 488 57 372L64 359C340 414 451 494 498 594C651 530 746 449 797 386C900 296 1063 504 618 598C689 625 769 665 836 712C858 705 874 712 880 722Z","風":"M136 779V512C136 314 128 94 28 -82L39 -90C239 76 250 325 250 513V598L251 593C313 592 379 594 442 598V495H384L290 533V192H303C340 192 379 211 379 219V260H442V89C339 84 254 81 205 81L263 -47C274 -45 284 -38 291 -25C446 13 560 44 645 70C657 38 665 6 667 -24C762 -110 863 90 597 193L586 187C603 161 620 131 634 99L544 94V260H609V216H625C654 216 700 234 701 240V457C716 460 728 466 732 472L644 539L601 495H544V607C593 612 638 618 676 625C705 613 726 614 738 623L631 729C547 687 384 634 250 608V751H743C738 452 739 105 838 -23C868 -68 915 -103 961 -74C982 -61 982 -17 960 45L972 228L962 229C953 190 942 151 930 116C925 102 919 100 911 111C850 187 846 533 860 730C885 735 899 742 905 750L791 846L731 779H268L136 835ZM379 288V466H442V288ZM609 288H544V466H609Z","神":"M614 443V259H522V443ZM729 443H824V259H729ZM614 471H522V640H614ZM729 471V640H824V471ZM40 647 49 619H271C224 497 122 344 13 245L21 236C71 263 120 297 166 335V-89H187C243 -89 280 -61 280 -53V419C303 384 324 340 332 301C412 240 492 389 287 451C329 498 366 547 392 594C402 595 411 596 417 598V141H432C478 141 522 166 522 177V230H614V-85H636C679 -85 728 -58 729 -45V230H824V155H842C879 155 933 177 934 185V626C952 629 964 637 969 644L866 724L815 669H729V801C755 805 763 816 765 830L614 845V669H528L417 714V630L345 708L281 647H278V808C304 812 313 822 314 836L170 848V647Z","罠":"M237 593H765V563L717 512H292L184 556C213 564 237 578 237 584ZM237 622V758H340V622ZM765 622H654V758H765ZM444 622V758H551V622ZM284 339H483C487 302 493 266 504 231H284ZM284 368V484H727V368ZM58 39 129 -91C140 -88 150 -79 156 -66C338 -2 457 46 538 83L537 96L284 63V202H513C557 85 646 -11 811 -63C870 -80 937 -88 960 -42C972 -16 963 4 930 29L940 137L929 140C916 106 898 69 887 51C879 39 869 36 850 42C744 71 674 128 634 202H924C938 202 948 207 951 218C910 254 844 305 844 305L786 231H620C606 265 597 301 594 339H727V303H746C784 303 840 325 841 333V468C859 471 871 480 877 487L782 557H784C820 557 878 576 879 582V739C899 743 913 752 920 760L807 844L755 786H247L125 834V550H141C151 550 160 551 170 553V50Z","技":"M396 456 405 428H467C494 309 536 214 592 137C511 49 407 -24 278 -75L285 -88C435 -54 553 1 646 72C711 5 789 -46 881 -87C900 -31 937 6 989 15L991 26C895 51 803 87 722 139C797 215 851 305 890 405C915 407 925 410 932 422L821 522L752 456H704V635H946C960 635 971 640 974 650C931 689 860 746 860 746L796 663H704V799C731 804 738 813 740 828L586 841V663H378L386 635H586V456ZM757 428C732 345 694 268 643 198C574 258 519 334 486 428ZM19 360 70 226C82 230 92 241 95 255L155 294V52C155 40 151 36 136 36C118 36 36 41 36 41V27C78 19 97 8 109 -9C122 -27 126 -54 128 -89C250 -78 266 -35 266 44V370C319 408 361 440 394 466L390 476L266 435V585H388C402 585 411 590 414 601C382 637 324 692 324 692L274 613H266V807C291 811 301 821 303 836L155 850V613H31L39 585H155V399C96 381 47 367 19 360Z"}
// Szerokości znaków Liberation Serif Bold w tysięcznych em (łacina, łacina rozszerzona, interpunkcja); reszta liczona jako 1 em.
const AT_METRIC={"chars":" !\"#$%&'()*+,-./0123456789:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~ ¡¢£¤¥¦§¨©ª«¬­®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿĀāĂăĄąĆćĈĉĊċČčĎďĐđĒēĔĕĖėĘęĚěĜĝĞğĠġĢģĤĥĦħĨĩĪīĬĭĮįİıĲĳĴĵĶķĸĹĺĻļĽľĿŀŁłŃńŅņŇňŉŊŋŌōŎŏŐőŒœŔŕŖŗŘřŚśŜŝŞşŠšŢţŤťŦŧŨũŪūŬŭŮůŰűŲųŴŵŶŷŸŹźŻżŽžſƀƁƂƃƄƅƆƇƈƉƊƋƌƍƎƏƐƑƒƓƔƕƖƗƘƙƚƛƜƝƞƟƠơƢƣƤƥƦƧƨƩƪƫƬƭƮƯưƱƲƳƴƵƶƷƸƹƺƻƼƽƾƿǀǁǂǃǄǅǆǇǈǉǊǋǌǍǎǏǐǑǒǓǔǕǖǗǘǙǚǛǜǝǞǟǠǡǢǣǤǥǦǧǨǩǪǫǬǭǮǯǰǱǲǳǴǵǶǷǸǹǺǻǼǽǾǿȀȁȂȃȄȅȆȇȈȉȊȋȌȍȎȏȐȑȒȓȔȕȖȗȘșȚțȜȝȞȟȠȡȢȣȤȥȦȧȨȩȪȫȬȭȮȯȰȱȲȳȴȵȶȷȸȹȺȻȼȽȾȿɀɁɂɃɄɅɆɇɈɉɊɋɌɍɎɏ           ​‌‍‎‏‐‒–—―‖‗‘’‚‛“”„‟†‡•…‪‫‬‭‮ ‰′″‴‹›‼‾⁄⁞⁪⁫⁬⁭⁮⁯←↑→↓↔↕↨⇔","w":[250,333,555,500,500,1000,833,278,333,333,500,570,250,333,250,278,500,500,500,500,500,500,500,500,500,500,333,333,570,570,570,500,930,722,667,722,722,667,611,778,778,389,500,778,667,944,722,778,611,778,722,556,667,722,722,1000,722,722,667,333,278,333,581,500,333,500,556,444,556,444,333,500,556,278,333,556,278,833,556,500,556,556,444,389,333,556,500,722,500,500,444,394,220,394,520,250,333,500,500,500,500,220,500,333,747,300,500,570,333,747,500,400,549,300,300,333,576,540,334,333,300,330,500,750,750,750,500,722,722,722,722,722,722,1000,722,667,667,667,667,389,389,389,389,722,722,778,778,778,778,778,570,778,722,722,722,722,722,611,556,500,500,500,500,500,500,722,444,444,444,444,444,278,278,278,278,500,556,500,500,500,500,500,549,500,556,556,556,556,500,556,500,722,500,722,500,722,500,722,444,722,444,722,444,722,444,722,733,722,556,667,444,667,444,667,444,667,444,667,444,778,500,778,500,778,500,778,500,778,556,778,556,389,278,389,278,389,278,389,278,389,278,823,552,500,333,778,556,556,667,278,667,278,667,469,667,396,667,278,722,556,722,556,722,556,729,769,556,778,500,778,500,778,500,1000,722,722,444,722,444,722,444,556,389,556,389,556,389,556,389,667,333,667,521,667,333,722,556,722,556,722,556,722,556,722,556,722,556,1000,722,722,500,722,667,444,667,444,667,444,278,556,755,661,556,661,556,722,722,444,722,816,661,556,519,667,739,528,611,500,778,722,782,307,389,778,556,278,491,940,722,556,778,778,554,1056,771,694,556,611,556,389,654,513,333,667,333,667,796,600,801,652,791,500,667,444,582,582,458,453,500,504,385,333,596,220,324,279,333,1389,1166,1000,1167,1000,611,1222,1055,889,722,500,389,278,778,500,722,556,722,556,722,556,722,556,722,556,444,722,500,722,500,1000,722,778,500,778,500,778,556,778,500,778,500,582,458,333,1389,1166,1000,778,500,970,646,722,556,722,500,1000,722,778,500,722,500,722,500,667,444,667,444,389,278,389,278,778,500,778,500,722,444,722,444,722,556,722,556,556,389,667,333,554,374,778,556,734,556,676,501,667,444,722,500,667,444,778,500,778,500,778,500,778,500,722,500,278,556,361,333,823,823,722,722,500,667,667,389,444,532,466,667,722,717,667,444,500,333,825,556,722,444,722,500,500,1000,500,1000,334,250,166,500,250,200,84,0,0,0,0,0,333,500,500,1000,1000,324,500,333,333,333,333,500,500,500,500,500,500,350,1000,0,0,0,0,0,200,1000,281,552,552,333,333,604,333,167,333,0,0,0,0,0,0,1000,500,1000,500,1000,500,500,1000]}
const AT_WIDTH=new Map(Array.from(AT_METRIC.chars,(c,i)=>[c,AT_METRIC.w[i]/1000]))
// Szerokości znaków nazwy w tysięcznych em z tabeli hmtx pliku third-party/atelier/DMSans-700.ttf.
const AT_NAME_METRIC={"chars":"0123456789 !\"#$%&'()*+,-./:;<=>?@ABCDEFGHIJKLMNOPQRSTUVWXYZ[\\]^_`abcdefghijklmnopqrstuvwxyz{|}~¡¢£¤¥¦§¨©ª«¬®¯°±²³´µ¶·¸¹º»¼½¾¿ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿĀāĂăĄąĆćĊċČčĎďĐđĒēĔĕĖėĘęĚěĞğĠġĢģĦħĨĩĪīĬĭĮįİıĲĳĶķĹĺĻļĽľĿŀŁłŃńŅņŇňŊŋŌōŎŏŐőŒœŔŕŖŗŘřŚśŞşŠšŢţŤťŨũŪūŬŭŮůŰűŲųŴŵŶŷŸŹźŻżŽž–—‘’‚“”„†‡•…‰‹›⁄←↑→↓↔↕↖↗↘↙","w":[704,364,577,603,650,622,634,537,633,635,235,309,367,857,604,902,781,197,405,405,513,579,246,576,252,427,254,278,579,579,579,538,1046,709,638,738,707,583,556,778,714,272,541,653,558,886,729,784,614,784,631,604,597,685,706,1018,670,635,577,377,427,377,677,725,235,586,655,607,655,602,371,596,618,274,274,578,267,941,617,610,655,655,409,532,433,616,565,820,571,604,490,470,272,470,579,309,607,627,560,650,272,617,339,785,506,514,579,510,401,363,579,361,356,235,624,652,252,266,237,486,514,838,873,925,538,709,709,709,709,709,709,945,738,583,583,583,583,272,272,272,272,719,729,784,784,784,784,784,579,777,685,685,685,685,635,614,711,586,586,586,586,586,586,944,607,602,602,602,602,267,267,267,267,640,617,610,610,610,610,610,579,594,616,616,616,616,604,655,604,709,586,709,586,709,586,738,607,738,607,738,607,707,759,719,685,583,602,583,602,583,602,583,602,583,602,778,596,778,596,778,596,772,648,272,267,272,267,272,267,272,267,272,267,778,516,653,578,558,267,558,267,558,372,558,457,583,295,729,617,729,617,729,617,729,608,784,610,784,610,784,610,1098,976,631,409,631,409,631,409,604,532,604,532,604,532,597,433,597,433,685,616,685,616,685,616,685,616,685,616,685,616,1018,820,635,604,635,577,490,577,490,577,490,696,918,255,255,255,453,453,454,603,604,387,687,1280,311,311,512,780,878,780,890,952,815,658,652,658,658]}
const AT_NAME_WIDTH=new Map(Array.from(AT_NAME_METRIC.chars,(c,i)=>[c,AT_NAME_METRIC.w[i]/1000]))
const AT_DEFS="<linearGradient id=\"copper\" x2=\"1\" y2=\".35\"><stop stop-color=\"#6b311f\"/><stop offset=\".14\" stop-color=\"#ffc38e\"/><stop offset=\".26\" stop-color=\"#fff5c3\"/><stop offset=\".44\" stop-color=\"#a34e28\"/><stop offset=\".55\" stop-color=\"#f8a365\"/><stop offset=\".76\" stop-color=\"#ffe4aa\"/><stop offset=\"1\" stop-color=\"#843215\"/></linearGradient><linearGradient id=\"metal\" x2=\".28\" y2=\"1\"><stop stop-color=\"#191625\"/><stop offset=\".08\" stop-color=\"#625d6b\"/><stop offset=\".31\" stop-color=\"#292936\"/><stop offset=\".6\" stop-color=\"#6f7184\"/><stop offset=\".93\" stop-color=\"#211927\"/><stop offset=\"1\" stop-color=\"#18131f\"/></linearGradient><linearGradient id=\"foil\" x2=\".055\" y2=\"1\"><stop stop-color=\"#e38f51\"/><stop offset=\".25\" stop-color=\"#ffdea1\"/><stop offset=\".48\" stop-color=\"#fff6d7\"/><stop offset=\".66\" stop-color=\"#ffda94\"/><stop offset=\".92\" stop-color=\"#e49755\"/><stop offset=\"1\" stop-color=\"#ffda94\"/></linearGradient><linearGradient id=\"paper\" x2=\".28\" y2=\"1\"><stop stop-color=\"#fff3df\"/><stop offset=\".3\" stop-color=\"#fff9ef\"/><stop offset=\"1\" stop-color=\"#f9e3ce\"/></linearGradient><linearGradient id=\"paperB\" x2=\".18\" y2=\"1\"><stop stop-color=\"#ffebce\"/><stop offset=\".2\" stop-color=\"#fff9ec\"/><stop offset=\".82\" stop-color=\"#fff8ee\"/><stop offset=\"1\" stop-color=\"#fbe8d5\"/></linearGradient><linearGradient id=\"ember\" x2=\".15\" y2=\"1\"><stop stop-color=\"#21171d\"/><stop offset=\".35\" stop-color=\"#4f271f\"/><stop offset=\"1\" stop-color=\"#241717\"/></linearGradient><linearGradient id=\"flare\"><stop stop-color=\"#ffffff\" stop-opacity=\".04\"/><stop offset=\".26\" stop-color=\"#fff3bb\" stop-opacity=\".38\"/><stop offset=\".61\" stop-color=\"#fff\" stop-opacity=\".04\"/><stop offset=\"1\" stop-color=\"#ad4011\" stop-opacity=\".12\"/></linearGradient><linearGradient id=\"starsBg\"><stop stop-color=\"#191323\" stop-opacity=\"0\"/><stop offset=\".36\" stop-color=\"#0d081c\" stop-opacity=\".48\"/><stop offset=\"1\" stop-color=\"#271322\" stop-opacity=\".75\"/></linearGradient><linearGradient id=\"holo\" x2=\"1\" y2=\"1\"><stop stop-color=\"#855722\"/><stop offset=\".3\" stop-color=\"#fdce7a\"/><stop offset=\".44\" stop-color=\"#fffac4\"/><stop offset=\".6\" stop-color=\"#f0ac49\"/><stop offset=\".92\" stop-color=\"#ffc671\"/></linearGradient>"
const AT_SIDES="<g><path d=\"M18 72H44V213L34 223V254L26 262V387L34 395V426L44 436V586H18Z\" fill=\"url(#ember)\" stroke=\"url(#copper)\" stroke-width=\"1.8\"/><path d=\"M49 73V172L43 178V210L27 226V242L19 250M49 582V478L43 472V440L27 424V408L19 400\" fill=\"none\" stroke=\"url(#copper)\" stroke-width=\"2.0\"/><path d=\"M49 72V572\" fill=\"none\" stroke=\"url(#copper)\" stroke-width=\"2.5\"/><path d=\"M22 104L38 120V198L23 213ZM22 543V436L38 451V527Z\" fill=\"none\" stroke=\"url(#copper)\" stroke-width=\"1.6\"/><path d=\"M25 121L34 131V195L25 203ZM25 523V447L34 458V514Z\" fill=\"#8a4224\" stroke=\"none\" stroke-width=\"1\"/><path d=\"M37 256L43 295V353L37 393L31 353V295Z\" fill=\"none\" stroke=\"url(#copper)\" stroke-width=\"1.8\"/><path d=\"M37 301L43 324L37 347L31 324Z\" fill=\"url(#copper)\" stroke=\"none\" stroke-width=\"1\"/></g><g transform=\"translate(630 0) scale(-1 1)\"><path d=\"M18 72H44V213L34 223V254L26 262V387L34 395V426L44 436V586H18Z\" fill=\"url(#ember)\" stroke=\"url(#copper)\" stroke-width=\"1.8\"/><path d=\"M49 73V172L43 178V210L27 226V242L19 250M49 582V478L43 472V440L27 424V408L19 400\" fill=\"none\" stroke=\"url(#copper)\" stroke-width=\"2.0\"/><path d=\"M49 72V572\" fill=\"none\" stroke=\"url(#copper)\" stroke-width=\"2.5\"/><path d=\"M22 104L38 120V198L23 213ZM22 543V436L38 451V527Z\" fill=\"none\" stroke=\"url(#copper)\" stroke-width=\"1.6\"/><path d=\"M25 121L34 131V195L25 203ZM25 523V447L34 458V514Z\" fill=\"#8a4224\" stroke=\"none\" stroke-width=\"1\"/><path d=\"M37 256L43 295V353L37 393L31 353V295Z\" fill=\"none\" stroke=\"url(#copper)\" stroke-width=\"1.8\"/><path d=\"M37 301L43 324L37 347L31 324Z\" fill=\"url(#copper)\" stroke=\"none\" stroke-width=\"1\"/></g>"
const AT_SERIF="'Liberation Serif','Times New Roman',serif"
const AT_CJK="'Noto Serif CJK JP','Yu Mincho','MS Mincho','Noto Sans CJK JP',serif"
// Strzałki Link: bit link_marker → numer z klawiatury numerycznej (układ źródła: 7 8 9 / 4 6 / 1 2 3).
export const AT_NUMPAD={64:7,128:8,256:9,8:4,32:6,1:1,2:2,4:3}
const atEsc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g,'')
const atNum=n=>String(Math.round(n*100)/100)
const atSc=n=>String(Math.round(n*1000)/1000)
export function atMeasure(text,z){let w=0;for(const ch of String(text))w+=AT_WIDTH.get(ch)??1;return w*z}
// Rodzaj ramki z modelu c2Face (card-face.js) i bitów typu: paleta, ikona zaklęcia / pułapki, Pendulum, ranga, Link.
export function atKind(f,type=0){
 const base=AT_PALETTE[f?.frame]?f.frame:'effect'
 const group=base==='spell'||base==='trap'?base:'monster'
 let icon=null
 if(group==='spell')icon=type&0x10000?'quick':type&0x20000?'continuous':type&0x40000?'equip':type&0x80000?'field':type&0x80?'rite':null
 if(group==='trap')icon=type&0x100000?'counter':type&0x20000?'continuous':null
 return {base,group,monster:group==='monster',pend:!!f?.pend&&group==='monster',rank:base==='xyz',link:base==='link',icon}
}
// Stały układ karty (jednostki 0,1 mm, karta 630 × 880), ten sam dla każdego rodzaju: pasek nazwy, ilustracja (Pendulum: pole skal
// i efektu na dole tego samego prostokąta), papier pola tekstu z linią „[ TYP ]”, obszar tekstu efektu i stopka (ATK / DEF albo pusta).
export const AT_BOX={name:{x:18,y:18,w:594,h:55},art:{x:40,y:80,w:550,h:486},pend:{x:40,y:434,w:550,h:132},pendText:{x:94,y:440,w:442,h:120},
 paper:{x:24,y:580,w:582,h:279},text:{x:34,y:616,w:562,h:204},foot:{x:34,y:826,w:562,h:30}}
// Dopasowanie czcionki: największy rozmiar (krok AT_FIT_STEP px) od min do max, przy którym fits(rozmiar) jest prawdą; wyszukiwanie binarne
// (fits rośnie razem z mniejszą czcionką). Bez sztywnej dolnej granicy: gdy nic się nie mieści, zwraca min. Rozmiar startowy w jednostkach
// karty (AT_TEXT_MAX × szerokość / 630), więc ta sama karta większa ma proporcjonalnie większy tekst i ten sam układ.
export const AT_TEXT_MAX=24,AT_PEND_MAX=21,AT_FIT_STEP=.25,AT_FIT_MIN=1
// Poniżej tego rozmiaru (px) karta pokazuje „Stuknij, aby powiększyć”.
export const AT_READ_PX=9
export function atFitSize(fits,max,min=AT_FIT_MIN,step=AT_FIT_STEP){
 let lo=0,hi=Math.floor((max-min)/step+1e-9)
 if(hi<0)return min
 if(fits(min+hi*step))return min+hi*step
 // niezmiennik: lo nieznane albo mieści się, hi się nie mieści
 if(!fits(min))return min
 while(hi-lo>1){const mid=(lo+hi)>>1;if(fits(min+mid*step))lo=mid;else hi=mid}
 return min+lo*step
}
// SVG ramki: base (tło pod ilustracją) i top (wszystko nad ilustracją, jak w kolejności rysowania źródła). Ilustracja i tekst to HTML
// między warstwami, w prostokątach AT_BOX. s: {uid,k,name,attr,attrLabel,level,arrows,scale,atk,def,link,category,metaW,live}.
export function atFrame(s){
 const k=s.k,type=k.monster?k.base:k.group
 const [dark,mid,edge,white]=AT_PALETTE[type]
 const H=AT_H,A=AT_BOX.art,P=AT_BOX.pend,boxY=AT_BOX.paper.y,right=A.x+A.w,bottom=A.y+A.h,center=A.y+A.h/2
 const escSpace=v=>atEsc(v).replaceAll(' ','&#160;')
 let out=''
 const g=v=>{out+=v}
 const rect=(x,y,w,h,f,st='none',d=1)=>g('<rect x="'+atNum(x)+'" y="'+atNum(y)+'" width="'+atNum(w)+'" height="'+atNum(h)+'" fill="'+f+'" stroke="'+st+'" stroke-width="'+d+'"/>')
 const path=(a,f,st='none',d=1)=>g('<path d="'+a+'" fill="'+f+'" stroke="'+st+'" stroke-width="'+d+'"/>')
 const circ=(x,y,r,f,st='none',d=1)=>g('<circle cx="'+atNum(x)+'" cy="'+atNum(y)+'" r="'+atNum(r)+'" fill="'+f+'" stroke="'+st+'" stroke-width="'+d+'"/>')
 const text=(x,y,str,z,fill,max=550,anchor='start')=>{
  const sc=Math.min(1,max/Math.max(1,atMeasure(str,z)))
  g('<text transform="translate('+atNum(x)+' '+atNum(y)+') scale('+atSc(sc)+' 1)" font-family="'+AT_SERIF+'" font-size="'+z+'" font-weight="700" text-anchor="'+anchor+'" fill="'+fill+'">'+escSpace(str)+'</text>')
 }
 const gradient=(id,a,b,d)=>'<linearGradient id="'+id+'" x2=".12" y2="1"><stop stop-color="'+a+'"/><stop offset=".48" stop-color="'+b+'"/><stop offset="1" stop-color="'+d+'"/></linearGradient>'
 const attr=k.monster?s.attr:k.group.toUpperCase()
 const defs=AT_DEFS.replace('#21171d',dark).replace('#4f271f',mid).replace('#241717',dark).replace('#ffebce',k.group==='spell'?'#cde9df':k.group==='trap'?'#f8d7e8':'#ffebce')
  +gradient('frame',dark,mid,dark)+gradient('twoTone',mid,dark,'#008d79')+gradient('gem','#251728',AT_ATTR[attr]?.[1]||mid,'#120e1c')
 const rim='url(#copper)',frame='url(#frame)',foil='url(#foil)',pen=k.pend?'url(#twoTone)':frame
 // warstwa pod ilustracją
 rect(0,0,AT_W,H,'#130f14');rect(10,10,610,H-20,pen,rim,3);rect(16,16,598,H-32,dark,rim,1.5);rect(18,18,594,H-36,pen)
 rect(A.x,A.y,A.w,A.h,'#130f14')
 const base=out
 out=''
 // warstwa nad ilustracją
 rect(A.x,A.y,A.w,A.h,'none',rim,1.7)
 // ornamenty Atelier zwężone do pasów między krawędzią ramki a ilustracją (18…40), wysokość ilustracji
 const side=AT_SIDES.slice(3,AT_SIDES.indexOf('</g>')).replaceAll('#8a4224',mid),sx=atSc((A.x-18)/31),sy=atSc(A.h/514)
 g('<g transform="translate(18 '+A.y+') scale('+sx+' '+sy+') translate(-18 -72)">'+side+'</g>')
 g('<g transform="translate(612 '+A.y+') scale(-'+sx+' '+sy+') translate(-18 -72)">'+side+'</g>')
 rect(18,18,594,55,frame);path('M18 72H525L539 79H590L605 72H612','none',rim,2.4)
 const name=(String(s.name||'').trim()||'Bez nazwy').normalize('NFC').replace(/\s+/g,' ')
 const words=name.split(' '),space=AT_NAME_WIDTH.get(' '),maxName=486
 const widths=words.map(word=>Array.from(word).reduce((w,ch)=>w+(AT_NAME_WIDTH.get(ch)??1),0))
 const width=widths.reduce((a,b)=>a+space+b)
 const title=(str,w,y,z)=>{
  const sc=Math.min(1,maxName/(w*z))
  const ink=k.base==='synchro'?'#172434':type==='effect'||type==='normal'?foil:white
  for(const shadow of (k.base==='synchro'?[false]:[true,false]))g('<text class="at-name" transform="translate(31 '+atNum(y+(shadow?1.5:0))+') scale('+atSc(sc)+' 1)" font-family="DM Sans, sans-serif" font-size="'+atNum(z)+'" font-weight="700" fill="'+(shadow?'#130f14':ink)+'">'+escSpace(str)+'</text>')
 }
 // Zmniejszaj krój do 29 jednostek. Dłuższy tytuł podziel w miejscu, które daje najkrótszy z możliwych dłuższych wierszy.
 if(width*29>maxName&&words.length>1){
  let j=1,left=widths[0],right=width-space-left
  for(let i=2;i<words.length;i++){
   const next=left+space+widths[i-1],rest=width-space-next
   if(Math.max(next,rest)>=Math.max(left,right))break
   j=i;left=next;right=rest
  }
  title(words.slice(0,j).join(' '),left,41,23);title(words.slice(j).join(' '),right,65,23)
 }else{
  const z=Math.max(29,Math.min(38,maxName/width))
  title(name,width,45+z*.33,z)
 }
 circ(565,48,31.7,'#120e15',rim,1.8)
 if(AT_ATTR[attr]){
  circ(565,48,30,'url(#gem)',edge)
  text(565,36,s.attrLabel||attr,11.3,'#fff9ea',47,'middle')
  const glyph=AT_ATTR[attr][0]
  if(AT_GLYPHS[glyph])g('<path transform="translate(544 69) scale(.042 -.042)" d="'+AT_GLYPHS[glyph]+'" fill="white"/>')
  else g('<text x="565" y="67" font-family="'+AT_CJK+'" font-size="34" font-weight="700" text-anchor="middle" fill="white">'+glyph+'</text>')
 }
 if(!k.monster&&k.icon){
  const ico={quick:'M5-18L-12 2H-2L-6 18 12-4H3Z',equip:'M-4-15H4V-5H14V3H4V16H-4V3H-14V-5H-4Z',field:'M0-15L4-5 15 0 4 5 0 15-4 5-15 0-4-5Z',counter:'M-15-3L-2-15V-8Q18-8 12 14Q8 0-2 2V9Z',rite:'M-14 3Q-14 12 0 12Q14 12 14 3Q14-5 0-17Q-14-5-14 3Z'}[k.icon]
  g('<g transform="translate('+atNum(right-36)+' '+atNum(A.y+36)+')">');circ(0,0,22,'#17151e',rim,2)
  if(ico)path(ico,'#fff3d3');else path('M0 0C-18-25-18 25 0 0C18-25 18 25 0 0','none','#fff3d3',4)
  g('</g>')
 }
 if(k.link){
  const on=new Set(s.arrows||[])
  for(const [idx,x,y,angle] of [[7,A.x+10,A.y+18,-45],[8,315,A.y+16,0],[9,right-10,A.y+18,45],[4,A.x,center,-90],[6,right,center,90],[1,A.x+10,bottom-21,-135],[2,315,bottom-22,180],[3,right-10,bottom-21,135]]){
   g('<g transform="translate('+atNum(x)+' '+atNum(y)+') rotate('+angle+')">')
   path('M0-19L27 17H-27Z','#0c1421','#b2bfcc',2.4);path('M0-13L20 13H-20Z',on.has(idx)?'#ff301e':'#2d4258',on.has(idx)?'#ffbe61':'#506985',1.3)
   g('</g>')
  }
 }
 // Pendulum: pole skal i efektu na dole ilustracji (ten sam prostokąt co u innych kart), skala niebieska z lewej, czerwona z prawej
 if(k.pend){
  rect(P.x,P.y,P.w,P.h,'#dcf7ee',rim,3)
  for(let i=0;i<2;i++){
   const x=i?P.x+P.w-26:P.x+26,v=i?s.scale?.r:s.scale?.l
   rect(x-24,P.y+3,48,P.h-6,'#afe1d5','#678f8a')
   g('<g transform="translate('+x+' '+atNum(P.y+P.h/2-14)+')">');path('M0-15L16 9H-16Z',i?'#c22c34':'#185ebf','#fff',1.5);g('</g>')
   text(x,P.y+P.h/2+26,v==null?'?':String(v),28,'#162a29',43,'middle')
  }
 }
 rect(20,boxY-4,590,H-13-boxY,dark,rim,2)
 rect(24,boxY,582,H-21-boxY,'url(#paperB)',rim,2)
 for(const xx of [23,607])for(const yy of [boxY,H-21])rect(xx-4,yy-4,8,8,rim,'#673614')
 // Level and Rank share the type line. Keep the right end clear for HTML controls.
 const n=k.monster&&!k.link?Math.min(13,Math.max(0,Math.round(s.level||0))):0
 const starEdge=596-(s.metaW||0),pitch=Math.min(26,(starEdge-34)*.51/Math.max(1,n))
 const d=pitch-3,left=starEdge-n*pitch
 text(34,boxY+24,'[ '+String(s.category||'').toUpperCase()+' ]',24,'#1b120c',Math.max(1,left-34-(n?10:0)))
 if(n){
  for(let i=0;i<n;i++){
   const x=left+(i+.5)*pitch,y=boxY+16,v=[]
   circ(x,y,d/2+.5,k.rank?'#16121a':'#7f240e',rim,1.5)
   for(let j=0;j<10;j++){const a=Math.PI*j/5,r=d*(j%2?.21:.44);v.push(atNum(x+r*Math.sin(a))+' '+atNum(y-r*Math.cos(a)))}
   // gwiazdka poziomu: źródło wycina ją ze skanu karty; tutaj wektor w barwach gwiazdki z karty
   path('M'+v.join('L')+'Z',k.rank?'#ffd12b':'#ffc53d',k.rank?'#e59318':'#fff0b8',k.rank?.8:.9)
  }
 }
 path('M34 '+atNum(boxY+30)+'H596','none','#b98966')
 if(k.monster){
  path('M35 '+atNum(H-54)+'H595','none','#332118',1.65)
  // ATK / DEF jak w źródle; wartość zmieniona przez silnik ze strzałką ▲ / ▼ i przekreśloną wartością z bazy
  const z=27,small=19,stats=[['ATK',s.atk,s.live?.atk],...(k.link?[]:[['DEF',s.def,s.live?.def]])]
  let raw='',w=0
  stats.forEach(([label,v,now],i)=>{
   if(i){raw+='&#160;&#160;&#160;&#160;';w+=z}
   const changed=now&&now[0]!=null&&now[1]!=null&&now[0]!==now[1]
   const lead=label+' / '
   raw+=escSpace(lead);w+=atMeasure(lead,z)
   if(changed){
    const up=now[0]>now[1],val=String(now[0])
    raw+='<tspan fill="'+(up?'#14633a':'#a3271c')+'">'+(up?'▲':'▼')+atEsc(val)+'</tspan><tspan font-size="'+small+'" fill="#5e4b3c" text-decoration="line-through">&#160;'+atEsc(String(now[1]))+'</tspan>'
    w+=z*.8+atMeasure(val,z)+atMeasure(' '+now[1],small)
   }else{raw+=atEsc(v??'?');w+=atMeasure(v??'?',z)}
  })
  if(k.link){const l='LINK–'+(s.link??0);raw+='&#160;&#160;&#160;&#160;'+escSpace(l);w+=z+atMeasure(l,z)}
  const sc=Math.min(1,410/Math.max(1,w))
  g('<text transform="translate(594 '+atNum(H-29)+') scale('+atSc(sc)+' 1)" font-family="'+AT_SERIF+'" font-size="'+z+'" font-weight="700" text-anchor="end" fill="#17110d">'+raw+'</text>')
 }
 const top=out
 // Każda warstwa ma własne gradienty z przedrostkiem karty: kilka kart na stronie (panel i powiększenie) nie dzieli identyfikatorów.
 const svg=(body,p)=>('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 '+AT_W+' '+H+'" width="100%" height="100%" aria-hidden="true" focusable="false"><defs>'+defs+'</defs>'+body+'</svg>')
  .replace(/\bid="([\w-]+)"/g,(m,a)=>'id="'+p+'-'+a+'"').replace(/url\(#([\w-]+)\)/g,(m,a)=>'url(#'+p+'-'+a+')')
 const uid=String(s.uid||'at').replace(/[^\w-]/g,'')
 return {base:svg(base,uid+'b'),top:svg(top,uid+'t')}
}
