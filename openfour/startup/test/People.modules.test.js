const { expect } = require("chai");
const { ethers } = require("hardhat");
const { loadFixture, setBalance, time } = require("@nomicfoundation/hardhat-network-helpers");
const { encodeModuleParams } = require("../scripts/lib/schema");

// The verifier in this file is a mock. It accepts every proof except one marked BAD, so nothing here says that a
// zero-knowledge proof is sound. Real Semaphore proofs are covered by the Foundry tests in ../test.

const UNIT = 10n ** 18n;
const HOUR = 3600n;
const DAY = 24n * HOUR;
const SALE_AMOUNT = 800_000n * UNIT;
const PEOPLE = 3n;
const ON_LIST = 6n; // twice the people needed, the shortest list that can be frozen
const CAP = SALE_AMOUNT / PEOPLE + 1n; // 800,000 / 3 leaves a rest, so it is rounded up
const ROOT = 111n;
const DEPTH = 20n;
const BAD = 0xbadn;
const MAX_UINT = ethers.MaxUint256;
const INITIALIZED = "Initializable: contract is already initialized";

const coder = ethers.AbiCoder.defaultAbiCoder();
const zero = ethers.ZeroAddress;

const encodeData = (people = PEOPLE, joinSeconds = DAY) =>
  coder.encode(["tuple(uint256 people,uint256 joinSeconds)"], [[people, joinSeconds]]);

const encodeProof = (nullifier, firstPoint = 1n) =>
  coder.encode(["uint256", "uint256[8]"], [nullifier, [firstPoint, 2, 3, 4, 5, 6, 7, 8]]);

function hookContext(token, trader, extras = {}) {
  return {
    token,
    trader,
    requestedAmount: UNIT,
    executedAmount: UNIT,
    isBuy: true,
    timestamp: 1,
    blockNumber: 1,
    curveQuote: 0,
    traderQuote: 0,
    proof: "0x",
    ...extras,
  };
}

function tradeContext(token, trader, extras = {}) {
  return {
    token,
    trader,
    amount: UNIT,
    isBuy: true,
    timestamp: 1,
    blockNumber: 1,
    remainingForSale: SALE_AMOUNT,
    totalRaised: 0,
    curveQuote: 0,
    proof: "0x",
    ...extras,
  };
}

describe("People modules", function () {
  // One launch, created and still open for newcomers.
  async function created() {
    const [creator, ann, bob, eve] = await ethers.getSigners();
    const factory = await ethers.deployContract("CloneFactory");
    const list = await ethers.deployContract("MockPeopleList");
    const verifier = await ethers.deployContract("MockPeopleVerifier");
    const token = await ethers.deployContract("MockPeopleToken");
    const core = await ethers.deployContract("MockPeopleCore");
    const dataImpl = await ethers.deployContract("PeopleDataModule", [await list.getAddress(), await verifier.getAddress()]);
    const tradeImpl = await ethers.deployContract("PeopleTradeModule");
    const tokenAddr = await token.getAddress();
    const coreAddr = await core.getAddress();

    async function cloneOf(name, impl) {
      const implAddr = await impl.getAddress();
      const addr = await factory.clone.staticCall(implAddr);
      await factory.clone(implAddr);
      return ethers.getContractAt(name, addr);
    }
    const newData = () => cloneOf("PeopleDataModule", dataImpl);
    const newTrade = () => cloneOf("PeopleTradeModule", tradeImpl);

    // What Core.tokens(token) answers, encoded with OpenFour's own interface.
    const coreInterface = (await ethers.getContractAt("IOpenFourCore", coreAddr)).interface;
    const setLaunch = (creatorAddr, saleAmount) =>
      core.setLaunch(tokenAddr, coreInterface.encodeFunctionResult("tokens", [
        1, creatorAddr, 1001, tokenAddr, "Example Token", "EXM", 1_000_000n * UNIT, saleAmount, 18n * UNIT,
        zero, zero, zero, zero, zero, zero, zero, 1, true, false, false,
      ]));

    const data = await newData();
    const trade = await newTrade();
    await data.init(tokenAddr, coreAddr, encodeData(), "1.0.0");
    await trade.init(tokenAddr, coreAddr, "0x", "1.0.0");
    await token.setCustomData(await data.getAddress());
    await setLaunch(creator.address, SALE_AMOUNT);
    await list.set(ROOT, DEPTH, ON_LIST);

    // The way through Core: trade module first, then the hook.
    async function play(wallet, amount, extras) {
      const c = hookContext(tokenAddr, wallet.address, { requestedAmount: amount, executedAmount: amount, ...extras });
      return core.trade(await trade.getAddress(), await data.getAddress(), c);
    }
    const buy = (wallet, amount, proof = "0x") => play(wallet, amount, { proof });
    const sell = (wallet, amount) => play(wallet, amount, { isBuy: false });
    // The hook alone, called by Core.
    async function hook(trader, extras) {
      await setBalance(coreAddr, UNIT);
      const asCore = await ethers.getImpersonatedSigner(coreAddr);
      return data.connect(asCore).afterHook(hookContext(tokenAddr, trader.address, extras));
    }
    const reason = (name, args = []) => data.interface.encodeErrorResult(name, args);

    return {
      creator, ann, bob, eve, list, verifier, token, core, dataImpl, tradeImpl, data, trade, tokenAddr, coreAddr,
      newData, newTrade, setLaunch, buy, sell, hook, reason,
    };
  }

  async function frozen() {
    const s = await created();
    await time.increaseTo(await s.data.joinDeadline());
    await s.data.freeze();
    return s;
  }

  // The creator has sat down with nullifier 1 and one token.
  async function opened() {
    const s = await frozen();
    await s.buy(s.creator, UNIT, encodeProof(1));
    return s;
  }

  describe("PeopleDataModule: init", function () {
    it("binds token and core and keeps params and version", async function () {
      const s = await loadFixture(created);
      const data = await s.newData();
      const tx = await data.init(s.tokenAddr, s.coreAddr, encodeData(7n, 2n * DAY), "1.2.3");
      const { timestamp } = await ethers.provider.getBlock(tx.blockNumber);

      expect(await data.token()).to.equal(s.tokenAddr);
      expect(await data.fourCore()).to.equal(s.coreAddr);
      expect(await data.peopleNeeded()).to.equal(7n);
      expect(await data.joinDeadline()).to.equal(BigInt(timestamp) + 2n * DAY);
      expect(await data.getInitParams()).to.equal(encodeData(7n, 2n * DAY));
      const tag = "module.data.people";
      expect(await data.descriptor()).to.deep.equal([ethers.id(tag).slice(0, 18), tag, "1.2.3"]);
    });

    it("runs once, and never on the implementation", async function () {
      const s = await loadFixture(created);
      const args = [s.tokenAddr, s.coreAddr, encodeData(), "1.0.0"];
      await expect(s.data.init(...args)).to.be.revertedWith(INITIALIZED);
      await expect(s.dataImpl.init(...args)).to.be.revertedWith(INITIALIZED);
    });

    it("refuses zero addresses and params out of range", async function () {
      const s = await loadFixture(created);
      const data = await s.newData();
      const init = (params, token = s.tokenAddr, core = s.coreAddr) => data.init(token, core, params, "1.0.0");

      await expect(init(encodeData(), zero)).to.be.revertedWith("People: zero address");
      await expect(init(encodeData(), s.tokenAddr, zero)).to.be.revertedWith("People: zero address");
      await expect(init("0x")).to.be.reverted;
      await expect(init(encodeData(2n))).to.be.revertedWith("People: too few people");
      await expect(init(encodeData(PEOPLE, 30n * DAY + 1n))).to.be.revertedWith("People: join window too long");
      await expect(init(encodeData(PEOPLE, 1n))).to.be.revertedWith("People: join window too short");
      await expect(init(encodeData(PEOPLE, 2n * HOUR - 1n))).to.be.revertedWith("People: join window too short");
    });

    it("accepts a join window of zero, twice the waiting time, and 30 days", async function () {
      const s = await loadFixture(created);
      for (const joinSeconds of [0n, 2n * HOUR, 30n * DAY]) {
        const data = await s.newData();
        await expect(data.init(s.tokenAddr, s.coreAddr, encodeData(PEOPLE, joinSeconds), "1.0.0")).to.not.be.reverted;
      }
    });

    it("cannot be deployed with a list or a verifier that has no code", async function () {
      const s = await loadFixture(created);
      const real = await s.list.getAddress();
      const factory = await ethers.getContractFactory("PeopleDataModule");
      await expect(factory.deploy(s.eve.address, real)).to.be.revertedWith("People: no code");
      await expect(factory.deploy(real, s.eve.address)).to.be.revertedWith("People: no code");
    });
  });

  describe("PeopleDataModule: freeze", function () {
    it("is refused until the join window is over, then open to everybody", async function () {
      const s = await loadFixture(created);
      const deadline = await s.data.joinDeadline();
      await time.setNextBlockTimestamp(deadline - 1n);
      await expect(s.data.connect(s.eve).freeze())
        .to.be.revertedWithCustomError(s.data, "PeopleNotFrozen").withArgs(deadline);

      await time.setNextBlockTimestamp(deadline);
      await expect(s.data.connect(s.eve).freeze())
        .to.emit(s.data, "Frozen").withArgs(ROOT, DEPTH, ON_LIST, CAP);
      expect(await s.data.root()).to.equal(ROOT);
      expect(await s.data.depth()).to.equal(DEPTH);
      expect(await s.data.peopleOnList()).to.equal(ON_LIST);
      expect(await s.data.frozenAt()).to.equal(deadline);
      expect(await s.data.creator()).to.equal(s.creator.address);
    });

    it("is refused while the list is shorter than twice the people needed", async function () {
      const s = await loadFixture(created);
      await time.increaseTo(await s.data.joinDeadline());
      await s.list.set(ROOT, DEPTH, ON_LIST - 1n);
      await expect(s.data.freeze())
        .to.be.revertedWithCustomError(s.data, "PeopleListTooShort").withArgs(ON_LIST - 1n, ON_LIST);
      await s.list.set(ROOT, DEPTH, ON_LIST);
      await expect(s.data.freeze()).to.not.be.reverted;
    });

    it("happens once, later changes of the list do not count", async function () {
      const s = await loadFixture(frozen);
      await s.list.set(222n, DEPTH + 1n, 100n);
      await expect(s.data.freeze()).to.be.revertedWithCustomError(s.data, "PeopleAlreadyFrozen");
      expect(await s.data.root()).to.equal(ROOT);
      expect(await s.data.depth()).to.equal(DEPTH);
    });

    it("sets a cap with which one person fewer cannot buy everything", async function () {
      const s = await loadFixture(frozen);
      const cap = await s.data.cap();
      expect(cap).to.equal(CAP);
      expect(cap * PEOPLE).to.be.at.least(SALE_AMOUNT);
      expect(cap * (PEOPLE - 1n)).to.be.below(SALE_AMOUNT);
    });

    it("is refused when Core does not know the token", async function () {
      const s = await loadFixture(created);
      await time.increaseTo(await s.data.joinDeadline());
      await s.setLaunch(zero, 0n);
      await expect(s.data.freeze()).to.be.revertedWith("People: unknown token");
      await s.core.setLaunch(s.tokenAddr, "0x");
      await expect(s.data.freeze()).to.be.revertedWith("People: Core.tokens failed");
    });
  });

  describe("PeopleDataModule: seats", function () {
    it("lets nobody buy before the freeze, the creator included", async function () {
      const s = await loadFixture(created);
      await expect(s.buy(s.creator, UNIT, encodeProof(1)))
        .to.be.revertedWithCustomError(s.data, "PeopleNotFrozen").withArgs(await s.data.joinDeadline());
    });

    it("keeps the first seat for the creator, who needs a proof too", async function () {
      const s = await loadFixture(frozen);
      await expect(s.buy(s.ann, UNIT, encodeProof(2)))
        .to.be.revertedWithCustomError(s.data, "PeopleCreatorFirst").withArgs(s.creator.address);
      await expect(s.buy(s.creator, UNIT)).to.be.revertedWithCustomError(s.data, "PeopleProofMissing");

      await expect(s.buy(s.creator, UNIT, encodeProof(1)))
        .to.emit(s.data, "Seated").withArgs(1, s.creator.address, 1, true);
      await expect(s.buy(s.ann, UNIT, encodeProof(2)))
        .to.emit(s.data, "Seated").withArgs(2, s.ann.address, 2, false);
    });

    it("lets everybody buy a day after the freeze when the creator stays away", async function () {
      const s = await loadFixture(frozen);
      const end = (await s.data.frozenAt()) + DAY;
      await time.setNextBlockTimestamp(end - 1n);
      await expect(s.buy(s.ann, UNIT, encodeProof(2)))
        .to.be.revertedWithCustomError(s.data, "PeopleCreatorFirst").withArgs(s.creator.address);
      await time.setNextBlockTimestamp(end);
      await expect(s.buy(s.ann, UNIT, encodeProof(2)))
        .to.emit(s.data, "Seated").withArgs(1, s.ann.address, 2, false);
      await expect(s.buy(s.creator, UNIT, encodeProof(1)))
        .to.emit(s.data, "Seated").withArgs(2, s.creator.address, 1, true);
    });

    it("needs a proof for the first buy of a wallet and none later", async function () {
      const s = await loadFixture(opened);
      const good = encodeProof(2);
      for (const proof of ["0x", ethers.dataSlice(good, 0, 287), `${good}00`]) {
        await expect(s.buy(s.ann, UNIT, proof)).to.be.revertedWithCustomError(s.data, "PeopleProofMissing");
      }
      await expect(s.buy(s.ann, UNIT, encodeProof(2, BAD)))
        .to.be.revertedWithCustomError(s.data, "PeopleInvalidProof");
      expect(await s.data.nullifierUsed(2)).to.equal(false);
      expect(await s.data.seated(s.ann.address)).to.equal(false);

      await s.buy(s.ann, UNIT, good);
      await expect(s.buy(s.ann, UNIT)).to.not.emit(s.data, "Seated");
      expect(await s.data.seated(s.ann.address)).to.equal(true);
      expect(await s.data.held(s.ann.address)).to.equal(2n * UNIT);
      expect(await s.data.people()).to.equal(2);
    });

    it("asks the verifier about this wallet, this token and the frozen list", async function () {
      const s = await loadFixture(opened);
      // Semaphore v4 hashes message and scope like this, so that they fit into its field.
      const hash = (addr) => BigInt(ethers.keccak256(ethers.zeroPadValue(addr, 32))) >> 8n;
      await s.verifier.expectCall(s.verifier.interface.encodeFunctionData("verifyProof", [
        [1, 2], [[3, 4], [5, 6]], [7, 8], [ROOT, 2, hash(s.ann.address), hash(s.tokenAddr)], DEPTH,
      ]));
      await s.list.set(222n, DEPTH + 1n, 100n);

      await expect(s.buy(s.bob, UNIT, encodeProof(2))).to.be.revertedWithCustomError(s.data, "PeopleInvalidProof");
      await expect(s.buy(s.ann, UNIT, encodeProof(3))).to.be.revertedWithCustomError(s.data, "PeopleInvalidProof");
      await expect(s.buy(s.ann, UNIT, encodeProof(2))).to.not.be.reverted;
    });

    it("gives one nullifier one seat, even after everything was sold", async function () {
      const s = await loadFixture(opened);
      await s.buy(s.ann, UNIT, encodeProof(2));
      await s.sell(s.ann, UNIT);
      await expect(s.buy(s.bob, UNIT, encodeProof(2)))
        .to.be.revertedWithCustomError(s.data, "PeopleAlreadySeated").withArgs(2);
      // The hook holds that line by itself, should a buy ever get past the trade module.
      await expect(s.hook(s.bob, { proof: encodeProof(2) }))
        .to.be.revertedWithCustomError(s.data, "PeopleAlreadySeated").withArgs(2);
      expect(await s.data.people()).to.equal(2);
    });
  });

  describe("PeopleDataModule: cap and selling", function () {
    it("stops a seat at the cap and makes room again when its wallet sells", async function () {
      const s = await loadFixture(opened);
      await expect(s.buy(s.ann, CAP + 1n, encodeProof(2))).to.be.revertedWith("MockPeopleCore: over maxAmount");
      await s.buy(s.ann, CAP, encodeProof(2));
      await expect(s.buy(s.ann, 1n))
        .to.be.revertedWithCustomError(s.data, "PeopleSeatFull").withArgs(s.ann.address, CAP);

      await s.sell(s.ann, 5n * UNIT);
      expect(await s.data.held(s.ann.address)).to.equal(CAP - 5n * UNIT);
      expect(await s.data.admission(s.ann.address, "0x")).to.deep.equal([5n * UNIT, "0x"]);
      await expect(s.buy(s.ann, 5n * UNIT)).to.not.be.reverted;
    });

    it("holds the cap in the hook too", async function () {
      const s = await loadFixture(opened);
      await s.buy(s.ann, CAP, encodeProof(2));
      await expect(s.hook(s.ann, { executedAmount: 1n }))
        .to.be.revertedWithCustomError(s.data, "PeopleSeatFull").withArgs(s.ann.address, CAP);
    });

    it("never counts below zero and gives a seller no seat", async function () {
      const s = await loadFixture(opened);
      await s.buy(s.ann, UNIT, encodeProof(2));
      await s.sell(s.ann, 3n * UNIT); // two of them came from somebody else
      expect(await s.data.held(s.ann.address)).to.equal(0);
      expect(await s.data.admission(s.ann.address, "0x")).to.deep.equal([CAP, "0x"]);

      await s.sell(s.bob, UNIT);
      expect(await s.data.seated(s.bob.address)).to.equal(false);
      expect(await s.data.people()).to.equal(2);
    });

    it("counts what was executed, not what was asked for", async function () {
      const s = await loadFixture(opened);
      await s.hook(s.ann, { requestedAmount: 9n * UNIT, executedAmount: 0n, proof: encodeProof(2) });
      expect(await s.data.seated(s.ann.address)).to.equal(false);
      await s.hook(s.ann, { requestedAmount: 9n * UNIT, executedAmount: 4n * UNIT, proof: encodeProof(2) });
      expect(await s.data.held(s.ann.address)).to.equal(4n * UNIT);
    });
  });

  describe("PeopleDataModule: admission", function () {
    it("names the reason and never reverts", async function () {
      const s = await loadFixture(created);
      const ask = (wallet, proof = "0x") => s.data.admission(wallet.address, proof);
      const refused = (name, args) => [0n, s.reason(name, args)];
      const deadline = await s.data.joinDeadline();
      expect(await ask(s.creator, encodeProof(1))).to.deep.equal(refused("PeopleNotFrozen", [deadline]));

      await time.increaseTo(deadline);
      await s.data.freeze();
      expect(await ask(s.ann, encodeProof(2))).to.deep.equal(refused("PeopleCreatorFirst", [s.creator.address]));
      expect(await ask(s.creator, encodeProof(1))).to.deep.equal([CAP, "0x"]);

      await s.buy(s.creator, CAP, encodeProof(1));
      expect(await ask(s.creator)).to.deep.equal(refused("PeopleSeatFull", [s.creator.address, CAP]));
      expect(await ask(s.ann)).to.deep.equal(refused("PeopleProofMissing"));
      expect(await ask(s.ann, encodeProof(1))).to.deep.equal(refused("PeopleAlreadySeated", [1]));
      expect(await ask(s.ann, encodeProof(2, BAD))).to.deep.equal(refused("PeopleInvalidProof"));
      expect(await ask(s.ann, encodeProof(2))).to.deep.equal([CAP, "0x"]);
    });
  });

  describe("PeopleDataModule: hooks", function () {
    const migrateContext = (token) => ({
      vault: zero, token, quoteAsset: zero, creator: zero, totalRaised: 0, remainingForSale: 0, timestamp: 1,
    });

    it("may be called by Core only", async function () {
      const s = await loadFixture(opened);
      for (const wallet of [s.creator, s.eve]) {
        const data = s.data.connect(wallet);
        await expect(data.afterHook(hookContext(s.tokenAddr, wallet.address, { proof: encodeProof(9) })))
          .to.be.revertedWith("People: only fourCore");
        await expect(data.onMigrate(migrateContext(s.tokenAddr))).to.be.revertedWith("People: only fourCore");
      }
    });

    it("refuse another token, also from Core", async function () {
      const s = await loadFixture(opened);
      await setBalance(s.coreAddr, UNIT);
      const data = s.data.connect(await ethers.getImpersonatedSigner(s.coreAddr));
      await expect(data.afterHook(hookContext(s.eve.address, s.ann.address))).to.be.revertedWith("People: wrong token");
      await expect(data.onMigrate(migrateContext(s.eve.address))).to.be.revertedWith("People: wrong token");
      await expect(data.onMigrate(migrateContext(s.tokenAddr))).to.not.be.reverted;
    });
  });

  describe("PeopleTradeModule", function () {
    it("initializes once and takes no params", async function () {
      const s = await loadFixture(created);
      const trade = await s.newTrade();
      await expect(trade.init(zero, s.coreAddr, "0x", "1.2.3")).to.be.revertedWith("PeopleTrade: zero address");
      await expect(trade.init(s.tokenAddr, zero, "0x", "1.2.3")).to.be.revertedWith("PeopleTrade: zero address");
      await expect(trade.init(s.tokenAddr, s.coreAddr, "0x00", "1.2.3"))
        .to.be.revertedWith("PeopleTrade: params not empty");

      await trade.init(s.tokenAddr, s.coreAddr, "0x", "1.2.3");
      expect(await trade.boundToken()).to.equal(s.tokenAddr);
      expect(await trade.fourCore()).to.equal(s.coreAddr);
      expect(await trade.getInitParams()).to.equal("0x");
      const tag = "module.trade.people";
      expect(await trade.descriptor()).to.deep.equal([ethers.id(tag).slice(0, 18), tag, "1.2.3"]);
      await expect(trade.init(s.tokenAddr, s.coreAddr, "0x", "1.2.3")).to.be.revertedWith(INITIALIZED);
      await expect(s.tradeImpl.init(s.tokenAddr, s.coreAddr, "0x", "1.2.3")).to.be.revertedWith(INITIALIZED);
    });

    it("refuses another token", async function () {
      const s = await loadFixture(opened);
      await expect(s.trade.evaluate(tradeContext(s.eve.address, s.ann.address)))
        .to.be.revertedWith("PeopleTrade: wrong token");
      await expect((await s.newTrade()).evaluate(tradeContext(zero, s.ann.address)))
        .to.be.revertedWith("PeopleTrade: wrong token");
    });

    it("returns the room of the seat when a buy is allowed and the reason when it is not", async function () {
      const s = await loadFixture(opened);
      const allowed = await s.trade.evaluate(tradeContext(s.tokenAddr, s.ann.address, { proof: encodeProof(2) }));
      expect(allowed.allowed).to.equal(true);
      expect(allowed.minAmount).to.equal(0);
      expect(allowed.maxAmount).to.equal(CAP);
      expect(allowed.fees).to.have.length(0);
      expect(allowed.revertData).to.equal("0x");

      const denied = await s.trade.evaluate(tradeContext(s.tokenAddr, s.ann.address));
      expect(denied.allowed).to.equal(false);
      expect(denied.maxAmount).to.equal(0);
      expect(denied.revertData).to.equal(s.reason("PeopleProofMissing"));
    });

    it("refuses buys, with a reason, when the token has no data module", async function () {
      const s = await loadFixture(opened);
      await s.token.setCustomData(zero);
      const denied = await s.trade.evaluate(tradeContext(s.tokenAddr, s.ann.address, { proof: encodeProof(2) }));
      expect(denied.allowed).to.equal(false);
      expect(denied.revertData)
        .to.equal(s.trade.interface.encodeErrorResult("PeopleMissingCustomData", [s.tokenAddr]));
    });

    it("never refuses a sale: no proof, no seat, no freeze, no data module needed", async function () {
      const s = await loadFixture(created);
      await s.token.setCustomData(zero);
      const sale = await s.trade.evaluate(tradeContext(s.tokenAddr, s.eve.address, { isBuy: false, amount: MAX_UINT }));
      expect(sale.allowed).to.equal(true);
      expect(sale.maxAmount).to.equal(MAX_UINT);
      expect(sale.fees).to.have.length(0);
      expect(sale.revertData).to.equal("0x");
    });
  });

  describe("encode schemas", function () {
    it("describes people and joinSeconds in the order of Params, both required", async function () {
      const { data } = await loadFixture(created);
      const schema = await data.moduleEncodeSchema();
      expect(schema.kind).to.equal("customData");
      expect(schema.version).to.equal(1);
      expect(schema.params.map((p) => [p.name, p.abiType, p.decimals, p.optional])).to.deep.equal([
        ["people", "uint256", 0n, false],
        ["joinSeconds", "uint256", 0n, false],
      ]);
      for (const p of schema.params) {
        expect(p.title).to.not.equal("");
        expect(p.hint).to.not.equal("");
      }
    });

    it("round-trips through OpenFour's own encoder and init", async function () {
      const s = await loadFixture(created);
      const schema = await s.data.moduleEncodeSchema();
      const form = { people: "7", joinSeconds: "7200" };
      expect(encodeModuleParams(schema, form)).to.equal(encodeData(7n, 7200n));
      expect(encodeModuleParams(schema, {})).to.equal(encodeData(100n, DAY)); // the defaults

      for (const values of [form, {}]) {
        const encoded = encodeModuleParams(schema, values);
        const data = await s.newData();
        await data.init(s.tokenAddr, s.coreAddr, encoded, "1.0.0");
        const [people, joinSeconds] = coder.decode(["uint256", "uint256"], await data.getInitParams());
        expect(encodeData(people, joinSeconds)).to.equal(encoded);
        expect(await data.peopleNeeded()).to.equal(people);
      }
    });

    it("shows limits that init agrees with", async function () {
      const s = await loadFixture(created);
      const [people, joinSeconds] = (await s.data.moduleEncodeSchema()).params;
      const init = async (...values) =>
        (await s.newData()).init(s.tokenAddr, s.coreAddr, encodeData(...values), "1.0.0");
      const least = BigInt(people.minValue);
      const longest = BigInt(joinSeconds.maxValue);
      await expect(init(least, BigInt(joinSeconds.minValue))).to.not.be.reverted;
      await expect(init(least, longest)).to.not.be.reverted;
      await expect(init(least - 1n, longest)).to.be.revertedWith("People: too few people");
      await expect(init(least, longest + 1n)).to.be.revertedWith("People: join window too long");
    });

    it("has no params for the trade module", async function () {
      const { trade } = await loadFixture(created);
      const schema = await trade.moduleEncodeSchema();
      expect(schema.kind).to.equal("trade");
      expect(schema.version).to.equal(1);
      expect(schema.params).to.have.length(0);
      expect(encodeModuleParams(schema, {})).to.equal("0x");
    });
  });

  describe("PeoplePresetValidator", function () {
    const PRESET_ID = 77001;
    const form = {
      name: "Example Token",
      symbol: "EXM",
      tokenUri: "ipfs://example",
      maxSupply: 1_000_000n * UNIT,
      saleAmount: SALE_AMOUNT,
      raiseAmount: 18n * UNIT,
      quoteAsset: "0x0000000000000000000000000000000000000001",
      tokenSalt: ethers.id("salt"),
      tokenParams: "0x01",
      vaultParams: "0x02",
      curveParams: "0x03",
      tradeParams: "0x",
      migrateParams: "0x04",
      customDataParams: encodeData(),
    };

    // Bonding knows no customDataParams, it must see the same form with that field empty.
    async function validators() {
      const bonding = await ethers.deployContract("MockPeopleBonding");
      const validator = await ethers.deployContract("PeoplePresetValidator", [await bonding.getAddress()]);
      await bonding.accept(PRESET_ID, { ...form, customDataParams: "0x" });
      const validate = (changes = {}, presetId = PRESET_ID) => validator.validate(presetId, { ...form, ...changes });
      return { validate };
    }

    it("accepts a valid form and hands the rest to Bonding unchanged", async function () {
      const { validate } = await loadFixture(validators);
      await expect(validate()).to.not.be.reverted;
    });

    it("refuses what Bonding refuses", async function () {
      const { validate } = await loadFixture(validators);
      await expect(validate({}, PRESET_ID + 1)).to.be.revertedWith("MockPeopleBonding: refused");
      await expect(validate({ raiseAmount: 1n })).to.be.revertedWith("MockPeopleBonding: refused");
    });

    it("wants no trade params and exactly two numbers for the seats", async function () {
      const { validate } = await loadFixture(validators);
      await expect(validate({ tradeParams: "0x00" })).to.be.revertedWith("PeopleValidator: tradeParams not empty");
      const good = encodeData();
      for (const customDataParams of ["0x", ethers.dataSlice(good, 0, 63), `${good}00`]) {
        await expect(validate({ customDataParams })).to.be.revertedWith("PeopleValidator: bad customDataParams");
      }
    });

    it("limits people to 3 at least and one per two tokens at most", async function () {
      const { validate } = await loadFixture(validators);
      const most = SALE_AMOUNT / (2n * UNIT);
      const withPeople = (people) => validate({ customDataParams: encodeData(people) });
      await expect(withPeople(2n)).to.be.revertedWith("PeopleValidator: bad people");
      await expect(withPeople(3n)).to.not.be.reverted;
      await expect(withPeople(most)).to.not.be.reverted;
      await expect(withPeople(most + 1n)).to.be.revertedWith("PeopleValidator: bad people");
    });

    it("limits the join window to 30 days", async function () {
      const { validate } = await loadFixture(validators);
      const withWindow = (joinSeconds) => validate({ customDataParams: encodeData(PEOPLE, joinSeconds) });
      await expect(withWindow(30n * DAY)).to.not.be.reverted;
      await expect(withWindow(30n * DAY + 1n)).to.be.revertedWith("PeopleValidator: join window too long");
    });

    it("cannot be deployed on an address without code", async function () {
      const [wallet] = await ethers.getSigners();
      await expect((await ethers.getContractFactory("PeoplePresetValidator")).deploy(wallet.address))
        .to.be.revertedWith("PeopleValidator: no code");
    });
  });
});
