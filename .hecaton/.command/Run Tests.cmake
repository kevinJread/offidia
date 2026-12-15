cmake_minimum_required(VERSION 3.20)

# 조작 테스트 전체 실행. node tools/test.mjs 를 돌린다(tests/*.test.js 를 헤드리스 Chromium 으로).
#
# 테스트 대상은 저장소의 ophidian.html 이 아니라 src 에서 새로 묶은 "시험용 사본"이다.
#   - 저장소의 ophidian.html 에는 앱이 쓴 사용자 문서가 들어 있어서, test.mjs 가 먼저 돌리는
#     build.mjs --check 를 통과하지 못한다(문서가 src/doc.json 과 다르면 실패). 시작 문서를 전제하는
#     테스트도 있다. 그래서 src 와 시작 문서(src/doc.json)로 OS 임시 폴더에 따로 묶고, OFFIDIA_HTML 로
#     그 사본을 가리킨 채 --no-check 로 돌린다.
#   - 그래서 지금 src 그대로를 시험하고(ophidian.html 을 다시 묶지 않아도 된다), 저장소의 ophidian.html 은
#     읽지도 쓰지도 않는다. 사본은 워크트리 경로마다 따로 둔다(동시에 돌려도 겹치지 않게).
#
# playwright-core 는 저장소에 넣지 않는다(tools/test.mjs 머리 주석). 환경변수 OFFIDIA_PLAYWRIGHT 나
# NODE_PATH 가 있으면 그것을 쓰고, 없으면 ~/offidia-pw 에 설치해 둔 것을 쓴다. 거기에도 없으면 처음
# 한 번 npm 으로 설치한다. 브라우저는 하네스가 playwright 가 내려받아 둔 Chromium 을 스스로 찾는다
# (없으면 npx playwright-core install chromium-headless-shell, 또는 OFFIDIA_CHROMIUM=<실행 파일>).
#
# 커맨드는 저장소 루트의 .hecaton/.command 에서만 스캔된다. 워크트리 안의 사본은 git 배포용이니 둘을 같이 고칠 것.
#
# execute_process 의 ENCODING 을 빠뜨리지 말 것 — test.mjs 의 한국어 출력(UTF-8)이 깨진다.

set(OFFIDIA_EXECUTE_PROCESS_ENCODING)
if(WIN32)
    set(OFFIDIA_EXECUTE_PROCESS_ENCODING ENCODING UTF-8)
endif()

# hecaton 이 -DWORKTREE_PATH 로 워크스페이스 루트를 넘긴다. cmake -P 로 직접 돌릴 때를 위한 폴백.
if(NOT DEFINED WORKTREE_PATH OR WORKTREE_PATH STREQUAL "")
    get_filename_component(WORKTREE_PATH "${CMAKE_CURRENT_LIST_DIR}/../.." ABSOLUTE)
endif()

foreach(script build.mjs test.mjs)
    if(NOT EXISTS "${WORKTREE_PATH}/tools/${script}")
        message(FATAL_ERROR "Script not found: ${WORKTREE_PATH}/tools/${script}")
    endif()
endforeach()

find_program(NODE_EXECUTABLE node)
if(NOT NODE_EXECUTABLE)
    message(FATAL_ERROR "node 를 찾지 못했습니다. Node.js 를 설치하거나 PATH 에 넣으세요.")
endif()

if(DEFINED BRANCH_NAME AND NOT BRANCH_NAME STREQUAL "")
    message(STATUS "Running offidia tests on ${BRANCH_NAME}...")
else()
    message(STATUS "Running offidia tests in ${WORKTREE_PATH}...")
endif()

# ----------------------------------------------------------------------------
# 1단계: playwright-core 위치
# ----------------------------------------------------------------------------
if(DEFINED ENV{OFFIDIA_PLAYWRIGHT} AND NOT "$ENV{OFFIDIA_PLAYWRIGHT}" STREQUAL "")
    message(STATUS "[1/3] playwright-core: $ENV{OFFIDIA_PLAYWRIGHT} (OFFIDIA_PLAYWRIGHT)")
elseif(DEFINED ENV{NODE_PATH} AND NOT "$ENV{NODE_PATH}" STREQUAL "")
    message(STATUS "[1/3] playwright-core: NODE_PATH 에서 찾는다 ($ENV{NODE_PATH})")
else()
    if(WIN32)
        set(user_home "$ENV{USERPROFILE}")
    else()
        set(user_home "$ENV{HOME}")
    endif()
    file(TO_CMAKE_PATH "${user_home}" user_home)
    set(PW_HOME "${user_home}/offidia-pw")
    set(PW_DIR "${PW_HOME}/node_modules/playwright-core")

    if(NOT EXISTS "${PW_DIR}/package.json")
        find_program(NPM_EXECUTABLE NAMES npm.cmd npm)
        if(NOT NPM_EXECUTABLE)
            message(FATAL_ERROR "playwright-core 가 없고 npm 도 찾지 못했습니다. ${PW_HOME} 에 playwright-core 를 설치하거나 OFFIDIA_PLAYWRIGHT 를 주세요.")
        endif()
        message(STATUS "[1/3] playwright-core 가 없어 ${PW_HOME} 에 설치합니다(처음 한 번만)...")
        file(MAKE_DIRECTORY "${PW_HOME}")
        # package.json 이 없으면 npm 이 상위 폴더의 package.json 을 찾아 엉뚱한 곳에 설치한다.
        if(NOT EXISTS "${PW_HOME}/package.json")
            file(WRITE "${PW_HOME}/package.json" "{\n  \"name\": \"offidia-pw\",\n  \"private\": true\n}\n")
        endif()
        execute_process(
            COMMAND "${NPM_EXECUTABLE}" install --no-audit --no-fund playwright-core
            WORKING_DIRECTORY "${PW_HOME}"
            RESULT_VARIABLE npm_result
            ${OFFIDIA_EXECUTE_PROCESS_ENCODING}
        )
        if(NOT npm_result EQUAL 0 OR NOT EXISTS "${PW_DIR}/package.json")
            message(FATAL_ERROR "playwright-core 설치 실패 (${npm_result})")
        endif()
    endif()

    message(STATUS "[1/3] playwright-core: ${PW_DIR}")
    set(ENV{OFFIDIA_PLAYWRIGHT} "${PW_DIR}")
endif()

# ----------------------------------------------------------------------------
# 2단계: 시험용 사본 묶기 (src + 시작 문서 → OS 임시 폴더)
# ----------------------------------------------------------------------------
if(WIN32)
    set(tmp_root "$ENV{TEMP}")
else()
    set(tmp_root "$ENV{TMPDIR}")
endif()
if(tmp_root STREQUAL "")
    set(tmp_root "/tmp")
endif()
file(TO_CMAKE_PATH "${tmp_root}" tmp_root)
string(SHA1 worktree_hash "${WORKTREE_PATH}")
string(SUBSTRING "${worktree_hash}" 0 10 worktree_hash)
set(TEST_HTML_DIR "${tmp_root}/offidia-run-tests-${worktree_hash}")
set(TEST_HTML "${TEST_HTML_DIR}/ophidian.html")
file(MAKE_DIRECTORY "${TEST_HTML_DIR}")

message(STATUS "[2/3] Building test copy: ${TEST_HTML}")
# --reset-doc: 사본의 문서는 언제나 시작 문서로(지난 실행의 사본이 남아 있어도 덮어쓴다).
execute_process(
    COMMAND "${NODE_EXECUTABLE}" "${WORKTREE_PATH}/tools/build.mjs" --reset-doc --out "${TEST_HTML}"
    WORKING_DIRECTORY "${WORKTREE_PATH}"
    RESULT_VARIABLE build_result
    ${OFFIDIA_EXECUTE_PROCESS_ENCODING}
)
if(NOT build_result EQUAL 0)
    message(FATAL_ERROR "Build failed (${build_result})")
endif()

# ----------------------------------------------------------------------------
# 3단계: 테스트
# ----------------------------------------------------------------------------
message(STATUS "[3/3] Running tests...")
set(ENV{OFFIDIA_HTML} "${TEST_HTML}")
# 캡처하지 않는다 — 테스트마다 한 줄씩 진행 상황이 흐르게 한다.
execute_process(
    COMMAND "${NODE_EXECUTABLE}" "${WORKTREE_PATH}/tools/test.mjs" --no-check
    WORKING_DIRECTORY "${WORKTREE_PATH}"
    RESULT_VARIABLE test_result
    ${OFFIDIA_EXECUTE_PROCESS_ENCODING}
)

if(test_result EQUAL 3)
    message(FATAL_ERROR "테스트 준비 안 됨 (playwright-core · Chromium · 대상 파일) — 위 안내를 보세요.")
elseif(NOT test_result EQUAL 0)
    message(FATAL_ERROR "Some tests failed (${test_result})")
endif()

message(STATUS "All tests passed!")
