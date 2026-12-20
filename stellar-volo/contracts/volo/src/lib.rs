#![no_std]
use soroban_sdk::{contract, contracterror, contractimpl, contracttype, token, Address, Env};

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyInit = 1,
    NotInit = 2,
    BadParams = 3,
    NoRule = 4,
    Inactive = 5,
    Expired = 6,
    OverPerRun = 7,
    OverTotal = 8,
    AlreadyRanToday = 9,
    WrongDay = 10,
}

#[contracttype]
pub enum Key {
    Executor,
    Next,
    Rule(u32),
}

#[contracttype]
#[derive(Clone)]
pub struct Rule {
    pub owner: Address,
    pub recipient: Address,
    pub token: Address,
    pub per_run: i128,
    pub total_cap: i128,
    pub spent: i128,
    pub expires_at: u64,
    pub weekday: u32, // 0=Sunday..6=Saturday, 7=any day
    pub last_day: Option<u64>,
    pub active: bool,
}

const DAY: u64 = 86400;
const TTL_MIN: u32 = 100_000;
const TTL_MAX: u32 = 500_000;

#[contract]
pub struct Volo;

fn load(env: &Env, id: u32) -> Result<Rule, Error> {
    let key = Key::Rule(id);
    let rule: Rule = env.storage().persistent().get(&key).ok_or(Error::NoRule)?;
    env.storage().persistent().extend_ttl(&key, TTL_MIN, TTL_MAX);
    Ok(rule)
}

fn save(env: &Env, id: u32, rule: &Rule) {
    let key = Key::Rule(id);
    env.storage().persistent().set(&key, rule);
    env.storage().persistent().extend_ttl(&key, TTL_MIN, TTL_MAX);
}

#[contractimpl]
impl Volo {
    pub fn init(env: Env, executor: Address) -> Result<(), Error> {
        if env.storage().instance().has(&Key::Executor) {
            return Err(Error::AlreadyInit);
        }
        env.storage().instance().set(&Key::Executor, &executor);
        env.storage().instance().set(&Key::Next, &0u32);
        Ok(())
    }

    pub fn create_rule(
        env: Env,
        owner: Address,
        recipient: Address,
        token: Address,
        per_run: i128,
        total_cap: i128,
        expires_at: u64,
        weekday: u32,
    ) -> Result<u32, Error> {
        owner.require_auth();
        if per_run <= 0 || total_cap < per_run || weekday > 7 {
            return Err(Error::BadParams);
        }
        if expires_at <= env.ledger().timestamp() {
            return Err(Error::BadParams);
        }
        let id: u32 = env.storage().instance().get(&Key::Next).ok_or(Error::NotInit)?;
        env.storage().instance().set(&Key::Next, &(id + 1));
        let rule = Rule {
            owner,
            recipient,
            token,
            per_run,
            total_cap,
            spent: 0,
            expires_at,
            weekday,
            last_day: None,
            active: true,
        };
        save(&env, id, &rule);
        Ok(id)
    }

    pub fn execute(env: Env, rule_id: u32, amount: i128) -> Result<(), Error> {
        let executor: Address = env.storage().instance().get(&Key::Executor).ok_or(Error::NotInit)?;
        executor.require_auth();

        let mut rule = load(&env, rule_id)?;
        if !rule.active {
            return Err(Error::Inactive);
        }
        let now = env.ledger().timestamp();
        if now >= rule.expires_at {
            return Err(Error::Expired);
        }
        if amount <= 0 || amount > rule.per_run {
            return Err(Error::OverPerRun);
        }
        let day = now / DAY;
        if rule.weekday != 7 && ((day + 4) % 7) as u32 != rule.weekday {
            return Err(Error::WrongDay);
        }
        if let Some(last) = rule.last_day {
            if day <= last {
                return Err(Error::AlreadyRanToday);
            }
        }
        if rule.spent + amount > rule.total_cap {
            return Err(Error::OverTotal);
        }

        // effects before interaction
        rule.spent += amount;
        rule.last_day = Some(day);
        save(&env, rule_id, &rule);

        token::TokenClient::new(&env, &rule.token).transfer_from(
            &env.current_contract_address(),
            &rule.owner,
            &rule.recipient,
            &amount,
        );
        Ok(())
    }

    pub fn cancel(env: Env, rule_id: u32) -> Result<(), Error> {
        let mut rule = load(&env, rule_id)?;
        rule.owner.require_auth();
        rule.active = false;
        save(&env, rule_id, &rule);
        Ok(())
    }

    pub fn get_rule(env: Env, rule_id: u32) -> Result<Rule, Error> {
        load(&env, rule_id)
    }
}

mod test;
