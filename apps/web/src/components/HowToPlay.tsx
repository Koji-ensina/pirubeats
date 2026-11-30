export function HowToPlay() {
  return (
    <section className="card-panel" aria-labelledby="como-jogar">
      <h2 id="como-jogar" className="h2">
        Como jogar
      </h2>
      <ol className="how">
        <li>
          <b>Uma pessoa vira o DJ</b>: abre o site no celular ligado na caixa de som e cria a sala.
        </li>
        <li>
          <b>Todo mundo entra</b> pelo QR code ou pelo link, só com um apelido.
        </li>
        <li>
          <b>Toca uma música misteriosa.</b> Arraste o disco para o lugar certo da sua linha do tempo, pelo ano.
        </li>
        <li>
          <b>Acertou, fica com a carta.</b> Os outros podem apostar uma ficha que você errou e roubar.
        </li>
        <li>
          <b>O primeiro a juntar 10 cartas vence.</b>
        </li>
      </ol>
    </section>
  );
}
